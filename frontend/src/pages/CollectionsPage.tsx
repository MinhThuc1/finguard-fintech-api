import {
  AlertCircle,
  Check,
  Copy,
  CreditCard,
  ExternalLink,
  Link2,
  Loader2,
  Plus,
  RefreshCw,
  Search,
  ShieldAlert,
  X,
  XCircle,
} from 'lucide-react';
import { AnimatePresence, motion } from 'motion/react';
import { type FormEvent, useEffect, useMemo, useState } from 'react';
import { Link } from 'react-router-dom';
import { FG_EASE, MotionItem, MotionPage } from '../components/MotionPrimitives';
import {
  cancelGatewayPaymentIntent,
  createGatewayPaymentIntent,
  fetchGatewayPaymentIntent,
  fetchProviderCapabilities,
  issueCheckoutLink,
  refreshGatewayPaymentIntent,
} from '../lib/flowguard-api';
import {
  getIntentStatusPresentation,
  getPaymentRailAvailability,
  getPaymentRailLabel,
  getRolePermissions,
  readScopedIntents,
  toFriendlyErrorMessage,
  upsertScopedIntent,
} from '../lib/flowguard-domain';
import { formatDateTime, formatVnd } from '../lib/format';
import { useAuthStore } from '../store/auth.store';
import { useUiStore } from '../store/ui.store';
import type {
  GatewayPaymentIntent,
  PaymentRail,
  ProviderCapabilityItem,
  ScopedIntentRecord,
} from '../types';

const PRESET_AMOUNTS = ['50000', '100000', '250000', '500000'] as const;
const RAILS: PaymentRail[] = ['PG_BANK_TRANSFER', 'PG_NAPAS', 'PG_CARD'];

function toScopedRecord(
  intent: GatewayPaymentIntent,
  existing?: ScopedIntentRecord,
): ScopedIntentRecord {
  return {
    id: intent.id,
    orderId: intent.orderId,
    invoiceNumber: intent.invoiceNumber,
    amountVnd: intent.amountVnd,
    rail: intent.rail,
    status: intent.status,
    description: intent.description,
    createdAt: intent.createdAt,
    expiresAt: intent.expiresAt,
    checkoutToken: existing?.checkoutToken ?? null,
    checkoutUrl: existing?.checkoutUrl ?? null,
  };
}

export function CollectionsPage() {
  const user = useAuthStore((s) => s.user);
  const activeWorkspaceId = useAuthStore((s) => s.activeWorkspaceId);
  const environmentMode = useAuthStore((s) => s.environmentMode);
  const showToast = useUiStore((s) => s.showToast);

  const [capabilities, setCapabilities] = useState<ProviderCapabilityItem[]>([]);
  const [recentIntents, setRecentIntents] = useState<ScopedIntentRecord[]>([]);
  const [selectedIntent, setSelectedIntent] = useState<ScopedIntentRecord | null>(null);

  // Create modal state
  const [createModalOpen, setCreateModalOpen] = useState(false);
  const [amountInput, setAmountInput] = useState('100000');
  const [description, setDescription] = useState('');
  const [rail, setRail] = useState<PaymentRail>('PG_BANK_TRANSFER');
  const [creating, setCreating] = useState(false);
  const [createError, setCreateError] = useState('');

  // Lookup state
  const [lookupId, setLookupId] = useState('');
  const [lookingUp, setLookingUp] = useState(false);
  const [lookupError, setLookupError] = useState('');

  // Detail action states
  const [issuingLink, setIssuingLink] = useState(false);
  const [refreshingIntent, setRefreshingIntent] = useState(false);
  const [cancellingIntent, setCancellingIntent] = useState(false);
  const [confirmCancel, setConfirmCancel] = useState(false);
  const [detailError, setDetailError] = useState('');
  const [copiedLink, setCopiedLink] = useState(false);

  const activeMembership =
    user?.memberships.find((m) => m.status === 'ACTIVE' && m.workspaceId === activeWorkspaceId) ??
    null;
  const perms = getRolePermissions(activeMembership?.roles ?? [], user?.role);

  useEffect(() => {
    let cancelled = false;
    fetchProviderCapabilities(environmentMode)
      .then((items) => {
        if (!cancelled) setCapabilities(items);
      })
      .catch(() => {
        if (!cancelled) setCapabilities([]);
      });
    return () => {
      cancelled = true;
    };
  }, [environmentMode]);

  useEffect(() => {
    if (!activeWorkspaceId) {
      setRecentIntents([]);
      setSelectedIntent(null);
      return;
    }
    const items = readScopedIntents(window.localStorage, activeWorkspaceId, environmentMode);
    setRecentIntents(items);
    setSelectedIntent(items[0] ?? null);
    setDetailError('');
    setConfirmCancel(false);
  }, [activeWorkspaceId, environmentMode]);

  useEffect(() => {
    if (!createModalOpen) return;
    const handleKeyDown = (event: KeyboardEvent) => {
      if (event.key === 'Escape' && !creating) {
        setCreateModalOpen(false);
      }
    };
    document.addEventListener('keydown', handleKeyDown);
    return () => document.removeEventListener('keydown', handleKeyDown);
  }, [createModalOpen, creating]);

  const railPolicies = useMemo(
    () =>
      RAILS.map((r) => ({
        rail: r,
        label: getPaymentRailLabel(r),
        policy: getPaymentRailAvailability(r, capabilities),
      })),
    [capabilities],
  );

  if (!user) return null;

  if (!activeMembership || !activeWorkspaceId) {
    return (
      <MotionPage>
        <div className="rounded-lg border border-line bg-surface p-6">
          <div className="flex items-center gap-2 text-base font-semibold text-ink">
            <CreditCard size={18} className="text-accent" />
            <span>Select or create a workspace first</span>
          </div>
          <p className="mt-2 text-sm text-muted">
            Payment collections belong to a specific merchant workspace and environment mode.
          </p>
          <Link
            to="/"
            className="mt-4 inline-flex items-center gap-2 rounded-md bg-action px-4 py-2 text-xs font-semibold text-action-ink"
          >
            Go to Overview
          </Link>
        </div>
      </MotionPage>
    );
  }

  if (!perms.canViewCollections) {
    return (
      <MotionPage>
        <div className="rounded-lg border border-line bg-surface p-6">
          <div className="flex items-center gap-2 text-base font-semibold text-ink">
            <ShieldAlert size={18} className="text-warning" />
            <span>Collections are outside your role scope</span>
          </div>
          <p className="mt-2 text-sm text-muted">
            Creating and inspecting payment requests requires an Owner, Finance, Cashier, or
            Auditor role in this workspace.
          </p>
        </div>
      </MotionPage>
    );
  }

  const persistAndSelect = (record: ScopedIntentRecord) => {
    const next = upsertScopedIntent(
      window.localStorage,
      activeWorkspaceId,
      environmentMode,
      record,
    );
    setRecentIntents(next);
    const updated = next.find((item) => item.id === record.id) ?? record;
    setSelectedIntent(updated);
  };

  const handleCreateSubmit = async (event: FormEvent) => {
    event.preventDefault();
    setCreateError('');
    const digitsOnly = amountInput.replace(/[^\d]/g, '');
    const normalizedAmount = digitsOnly ? BigInt(digitsOnly).toString() : '0';
    if (!digitsOnly || BigInt(digitsOnly) <= 0n) {
      setCreateError('Enter a positive whole-number amount in VND.');
      return;
    }

    const chosenPolicy = getPaymentRailAvailability(rail, capabilities);
    if (!chosenPolicy.selectable) {
      setCreateError(chosenPolicy.note ?? 'This payment method is currently unavailable.');
      return;
    }

    setCreating(true);
    try {
      const { intent } = await createGatewayPaymentIntent(activeWorkspaceId, environmentMode, {
        orderId: crypto.randomUUID(),
        rail,
        amountVnd: normalizedAmount,
        description: description.trim() || undefined,
        idempotencyKey: crypto.randomUUID(),
      });
      persistAndSelect(toScopedRecord(intent));
      setDescription('');
      setConfirmCancel(false);
      setCreateModalOpen(false);
      showToast(`Payment request ${intent.invoiceNumber} created`);
    } catch (err) {
      setCreateError(
        toFriendlyErrorMessage(err, 'Could not create the payment request right now.'),
      );
    } finally {
      setCreating(false);
    }
  };

  const handleLookupSubmit = async (event: FormEvent) => {
    event.preventDefault();
    const id = lookupId.trim();
    if (!id) return;
    setLookupError('');
    setLookingUp(true);
    try {
      const intent = await fetchGatewayPaymentIntent(activeWorkspaceId, environmentMode, id);
      const existing = recentIntents.find((item) => item.id === intent.id);
      persistAndSelect(toScopedRecord(intent, existing));
      setLookupId('');
      setConfirmCancel(false);
      showToast(`Loaded payment request ${intent.invoiceNumber}`);
    } catch (err) {
      setLookupError(
        toFriendlyErrorMessage(err, 'Could not find a payment request with that reference.'),
      );
    } finally {
      setLookingUp(false);
    }
  };

  const handleSelectIntent = async (item: ScopedIntentRecord) => {
    setSelectedIntent(item);
    setDetailError('');
    setConfirmCancel(false);
    try {
      const fresh = await fetchGatewayPaymentIntent(activeWorkspaceId, environmentMode, item.id);
      persistAndSelect(toScopedRecord(fresh, item));
    } catch {
      // Keep cached display if offline; detail panel allows explicit refresh
    }
  };

  const handleIssueCheckoutLink = async () => {
    if (!selectedIntent) return;
    setDetailError('');
    setIssuingLink(true);
    try {
      const res = await issueCheckoutLink(activeWorkspaceId, environmentMode, selectedIntent.id);
      const checkoutUrl = `${window.location.origin}/checkout/${encodeURIComponent(res.checkoutToken)}`;
      persistAndSelect({
        ...selectedIntent,
        checkoutToken: res.checkoutToken,
        checkoutUrl,
        expiresAt: res.expiresAt,
      });
      showToast('Customer checkout link generated');
    } catch (err) {
      setDetailError(
        toFriendlyErrorMessage(err, 'Could not generate a customer checkout link right now.'),
      );
    } finally {
      setIssuingLink(false);
    }
  };

  const handleRefreshIntent = async () => {
    if (!selectedIntent) return;
    setDetailError('');
    setRefreshingIntent(true);
    try {
      const updated = await refreshGatewayPaymentIntent(
        activeWorkspaceId,
        environmentMode,
        selectedIntent.id,
      );
      persistAndSelect(toScopedRecord(updated, selectedIntent));
      showToast(`Status refreshed: ${getIntentStatusPresentation(updated.status).label}`);
    } catch (err) {
      setDetailError(
        toFriendlyErrorMessage(err, 'Could not refresh status from SePay right now.'),
      );
    } finally {
      setRefreshingIntent(false);
    }
  };

  const handleCancelIntent = async () => {
    if (!selectedIntent) return;
    setDetailError('');
    setCancellingIntent(true);
    try {
      const updated = await cancelGatewayPaymentIntent(
        activeWorkspaceId,
        environmentMode,
        selectedIntent.id,
      );
      persistAndSelect(toScopedRecord(updated, selectedIntent));
      setConfirmCancel(false);
      showToast(`Payment request ${updated.invoiceNumber} cancelled`);
    } catch (err) {
      setDetailError(
        toFriendlyErrorMessage(err, 'Could not cancel this payment request right now.'),
      );
    } finally {
      setCancellingIntent(false);
    }
  };

  const copyCheckoutUrl = async (url: string) => {
    try {
      await navigator.clipboard.writeText(url);
      setCopiedLink(true);
      showToast('Checkout link copied');
      setTimeout(() => setCopiedLink(false), 2000);
    } catch {
      showToast('Could not copy automatically');
    }
  };

  return (
    <MotionPage className="space-y-5">
      {/* Header + New Payment Request modal button */}
      <MotionItem className="flex flex-wrap items-end justify-between gap-4">
        <div>
          <p className="tabular-mono text-[11px] font-medium tracking-[0.12em] text-muted-subtle uppercase">
            Hosted Payment Collection · {environmentMode === 'LIVE' ? 'Live' : 'Sandbox'}
          </p>
          <h1 className="mt-1 text-2xl font-semibold tracking-tight text-ink sm:text-3xl">
            Payment Collections
          </h1>
          <p className="mt-1 text-sm text-muted">
            Create hosted SePay payment requests and share expiring customer checkout links.
          </p>
        </div>

        {perms.canCreateIntent && (
          <button
            type="button"
            onClick={() => {
              setCreateError('');
              setCreateModalOpen(true);
            }}
            className="inline-flex items-center gap-2 rounded-md bg-action px-4 py-2 text-xs font-semibold text-action-ink transition-colors hover:bg-action-hover"
          >
            <Plus size={15} />
            <span>New payment request</span>
          </button>
        )}
      </MotionItem>

      {/* Row 1: Find Request by Reference (before request listing) */}
      <MotionItem>
        <section className="rounded-lg border border-line bg-surface p-5">
          <div className="flex items-center gap-2 text-xs font-semibold text-ink">
            <Search size={14} className="text-accent" />
            <span>Find request by reference</span>
          </div>
          {lookupError && <p className="mt-2 text-xs text-danger">{lookupError}</p>}
          <form onSubmit={handleLookupSubmit} className="mt-3 flex flex-col gap-2 sm:flex-row">
            <input
              type="text"
              value={lookupId}
              onFocus={() => {
                if (lookupError) setLookupError('');
              }}
              onChange={(e) => {
                setLookupId(e.target.value);
                if (lookupError) setLookupError('');
              }}
              placeholder="Paste payment request reference"
              className="tabular-mono min-w-0 flex-1 rounded-md border border-line bg-[var(--input-bg)] px-3.5 py-2 text-xs text-ink placeholder:text-muted-subtle focus:border-accent focus:outline-none"
            />
            <button
              type="submit"
              disabled={lookingUp}
              className="inline-flex shrink-0 items-center justify-center gap-1.5 rounded-md border border-line-strong bg-surface-2 px-4 py-2 text-xs font-medium text-ink hover:bg-surface-3 disabled:opacity-60"
            >
              {lookingUp ? <Loader2 size={13} className="animate-spin" /> : <Search size={13} />}
              <span>Find</span>
            </button>
          </form>
        </section>
      </MotionItem>

      {/* Row 2: Request Listing */}
      <MotionItem>
        <section className="rounded-lg border border-line bg-surface">
          <div className="flex items-center justify-between border-b border-line px-5 py-3.5">
            <span className="text-xs font-semibold text-ink">
              Recent in {environmentMode === 'LIVE' ? 'Live' : 'Sandbox'} ({recentIntents.length})
            </span>
          </div>
          {recentIntents.length === 0 ? (
            <div className="px-5 py-6 text-xs text-muted">
              No payment requests recorded in this workspace and mode yet.
            </div>
          ) : (
            <div className="divide-y divide-line">
              {recentIntents.map((item) => {
                const badge = getIntentStatusPresentation(item.status);
                const isSelected = selectedIntent?.id === item.id;
                return (
                  <button
                    key={item.id}
                    type="button"
                    onClick={() => void handleSelectIntent(item)}
                    className={`flex w-full items-center justify-between gap-3 px-5 py-3.5 text-left transition-colors ${
                      isSelected ? 'bg-[var(--rail-active)]' : 'hover:bg-[var(--rail-hover)]'
                    }`}
                  >
                    <div className="min-w-0">
                      <div className="tabular-mono truncate text-xs font-semibold text-ink">
                        {item.invoiceNumber}
                      </div>
                      <div className="mt-0.5 truncate text-[11px] text-muted">
                        {item.description || getPaymentRailLabel(item.rail)}
                      </div>
                    </div>
                    <div className="shrink-0 text-right">
                      <div className="tabular-mono text-xs font-semibold text-ink">
                        {formatVnd(item.amountVnd)}
                      </div>
                      <div
                        className={`mt-0.5 text-[10px] font-medium ${
                          badge.tone === 'success'
                            ? 'text-success'
                            : badge.tone === 'warning'
                              ? 'text-warning'
                              : badge.tone === 'danger'
                                ? 'text-danger'
                                : 'text-muted'
                        }`}
                      >
                        {badge.label}
                      </div>
                    </div>
                  </button>
                );
              })}
            </div>
          )}
        </section>
      </MotionItem>

      {/* Row 3: Selected Request Detail */}
      <MotionItem>
        {!selectedIntent ? (
          <div className="flex min-h-[220px] flex-col items-center justify-center rounded-lg border border-line bg-surface p-8 text-center">
            <CreditCard size={26} className="text-muted-subtle" />
            <h2 className="mt-3 text-base font-semibold text-ink">No payment request selected</h2>
            <p className="mt-1 max-w-sm text-xs leading-relaxed text-muted">
              Click New payment request above or find an existing reference to generate a customer
              checkout link and track payment confirmation.
            </p>
          </div>
        ) : (
          <section className="rounded-lg border border-line bg-surface p-6">
            {(() => {
              const badge = getIntentStatusPresentation(selectedIntent.status);
              const canIssueLink = perms.canCreateIntent && selectedIntent.status === 'READY';
              const canCancel =
                perms.canManageIntent &&
                selectedIntent.status !== 'CONFIRMED' &&
                selectedIntent.status !== 'CANCELLED';

              return (
                <div className="space-y-6">
                  <div className="flex flex-wrap items-start justify-between gap-4 border-b border-line pb-5">
                    <div>
                      <div className="text-xs text-muted">Invoice number</div>
                      <h2 className="tabular-mono mt-0.5 text-lg font-semibold text-ink">
                        {selectedIntent.invoiceNumber}
                      </h2>
                      <div className="tabular-mono mt-2 text-3xl font-semibold tracking-tight text-ink">
                        {formatVnd(selectedIntent.amountVnd)}
                      </div>
                    </div>

                    <span
                      className={`rounded border px-2.5 py-1 text-xs font-semibold ${
                        badge.tone === 'success'
                          ? 'border-success-line bg-success-soft text-success'
                          : badge.tone === 'warning'
                            ? 'border-warning-line bg-warning-soft text-warning'
                            : badge.tone === 'danger'
                              ? 'border-danger-line bg-danger-soft text-danger'
                              : 'border-line bg-surface-2 text-muted'
                      }`}
                    >
                      {badge.label}
                    </span>
                  </div>

                  {detailError && (
                    <div
                      role="alert"
                      className="flex items-start gap-2 rounded-md border border-danger-line bg-danger-soft px-3.5 py-2.5 text-xs text-danger"
                    >
                      <AlertCircle size={14} className="mt-0.5 shrink-0" />
                      <span>{detailError}</span>
                    </div>
                  )}

                  <dl className="grid grid-cols-1 gap-3 text-xs sm:grid-cols-2">
                    <div className="rounded-md border border-line bg-bg p-3.5">
                      <dt className="text-muted">Checkout method</dt>
                      <dd className="mt-1 font-semibold text-ink">
                        {getPaymentRailLabel(selectedIntent.rail)}
                      </dd>
                    </div>
                    <div className="rounded-md border border-line bg-bg p-3.5">
                      <dt className="text-muted">Expires at</dt>
                      <dd className="tabular-mono mt-1 font-medium text-ink">
                        {formatDateTime(selectedIntent.expiresAt)}
                      </dd>
                    </div>
                    <div className="rounded-md border border-line bg-bg p-3.5 sm:col-span-2">
                      <dt className="text-muted">Description</dt>
                      <dd className="mt-1 text-ink">
                        {selectedIntent.description || 'No note attached'}
                      </dd>
                    </div>
                    <div className="rounded-md border border-line bg-bg p-3.5 sm:col-span-2">
                      <dt className="text-muted">Request reference</dt>
                      <dd className="tabular-mono mt-1 break-all text-muted-subtle">
                        {selectedIntent.id}
                      </dd>
                    </div>
                  </dl>

                  {/* Customer Checkout Link Block */}
                  <div className="rounded-md border border-line bg-bg p-4">
                    <div className="flex flex-wrap items-center justify-between gap-2">
                      <div className="flex items-center gap-2 text-xs font-semibold text-ink">
                        <Link2 size={15} className="text-accent" />
                        <span>Customer checkout link</span>
                      </div>
                      {canIssueLink && (
                        <button
                          type="button"
                          disabled={issuingLink}
                          onClick={() => void handleIssueCheckoutLink()}
                          className="inline-flex items-center gap-1.5 rounded-md bg-action px-3 py-1.5 text-xs font-semibold text-action-ink hover:bg-action-hover disabled:opacity-60"
                        >
                          {issuingLink ? (
                            <Loader2 size={13} className="animate-spin" />
                          ) : (
                            <Link2 size={13} />
                          )}
                          <span>
                            {selectedIntent.checkoutUrl ? 'Issue fresh link' : 'Generate link'}
                          </span>
                        </button>
                      )}
                    </div>

                    {selectedIntent.checkoutUrl ? (
                      <div className="mt-3 space-y-2.5">
                        <div className="tabular-mono break-all rounded border border-line bg-surface px-3 py-2 text-[11px] text-ink">
                          {selectedIntent.checkoutUrl}
                        </div>
                        <div className="flex flex-wrap gap-2">
                          <button
                            type="button"
                            onClick={() => void copyCheckoutUrl(selectedIntent.checkoutUrl!)}
                            className="inline-flex items-center gap-1.5 rounded-md border border-line-strong bg-surface px-3 py-1.5 text-xs font-medium text-ink hover:bg-surface-2"
                          >
                            {copiedLink ? <Check size={13} /> : <Copy size={13} />}
                            <span>Copy link</span>
                          </button>
                          <a
                            href={selectedIntent.checkoutUrl}
                            target="_blank"
                            rel="noreferrer"
                            className="inline-flex items-center gap-1.5 rounded-md border border-accent-line bg-accent-soft px-3 py-1.5 text-xs font-semibold text-accent hover:opacity-90"
                          >
                            <span>Open checkout page</span>
                            <ExternalLink size={13} />
                          </a>
                        </div>
                      </div>
                    ) : (
                      <p className="mt-2 text-xs text-muted">
                        {canIssueLink
                          ? 'Generate a single-order expiring link to share with your customer.'
                          : 'Checkout links can only be generated while a request is ready to pay.'}
                      </p>
                    )}
                  </div>

                  {/* Finance / Owner Actions */}
                  {perms.canManageIntent && (
                    <div className="flex flex-wrap items-center justify-between gap-3 border-t border-line pt-4">
                      <button
                        type="button"
                        disabled={refreshingIntent}
                        onClick={() => void handleRefreshIntent()}
                        className="inline-flex items-center gap-2 rounded-md border border-line-strong bg-surface-2 px-3.5 py-2 text-xs font-medium text-ink hover:bg-surface-3 disabled:opacity-60"
                      >
                        <RefreshCw size={14} className={refreshingIntent ? 'animate-spin' : ''} />
                        <span>Refresh status from SePay</span>
                      </button>

                      {canCancel && !confirmCancel && (
                        <button
                          type="button"
                          onClick={() => setConfirmCancel(true)}
                          className="inline-flex items-center gap-1.5 rounded-md border border-danger-line bg-danger-soft px-3.5 py-2 text-xs font-medium text-danger hover:opacity-90"
                        >
                          <XCircle size={14} />
                          <span>Cancel request</span>
                        </button>
                      )}
                    </div>
                  )}

                  {confirmCancel && (
                    <div className="flex flex-wrap items-center justify-between gap-3 rounded-md border border-danger-line bg-danger-soft px-4 py-3 text-xs text-danger">
                      <span>Cancel this unpaid payment request? This cannot be undone.</span>
                      <div className="flex items-center gap-2">
                        <button
                          type="button"
                          onClick={() => setConfirmCancel(false)}
                          className="rounded border border-line bg-surface px-3 py-1.5 text-ink"
                        >
                          Keep open
                        </button>
                        <button
                          type="button"
                          disabled={cancellingIntent}
                          onClick={() => void handleCancelIntent()}
                          className="inline-flex items-center gap-1.5 rounded border border-danger bg-surface px-3 py-1.5 font-semibold text-danger disabled:opacity-60"
                        >
                          {cancellingIntent && <Loader2 size={12} className="animate-spin" />}
                          <span>Confirm cancel</span>
                        </button>
                      </div>
                    </div>
                  )}
                </div>
              );
            })()}
          </section>
        )}
      </MotionItem>

      {/* New Payment Request Pop-Up Modal */}
      <AnimatePresence>
        {createModalOpen && perms.canCreateIntent && (
          <motion.div
            initial={{ opacity: 0 }}
            animate={{ opacity: 1 }}
            exit={{ opacity: 0 }}
            transition={{ duration: 0.16, ease: FG_EASE }}
            onClick={() => {
              if (!creating) setCreateModalOpen(false);
            }}
            className="fixed inset-0 z-50 grid place-items-center bg-black/60 p-4 backdrop-blur-xs"
          >
            <motion.div
              role="dialog"
              aria-modal="true"
              aria-labelledby="new-payment-modal-title"
              initial={{ opacity: 0, y: 12, scale: 0.98 }}
              animate={{ opacity: 1, y: 0, scale: 1 }}
              exit={{ opacity: 0, y: 8, scale: 0.98 }}
              transition={{ duration: 0.18, ease: FG_EASE }}
              onClick={(e) => e.stopPropagation()}
              className="max-h-[90svh] w-full max-w-md overflow-y-auto rounded-lg border border-line-strong bg-surface p-6"
              style={{ boxShadow: 'var(--float-shadow)' }}
            >
              <div className="flex items-center justify-between gap-3 border-b border-line pb-4">
                <div className="flex items-center gap-2.5">
                  <Plus size={17} className="shrink-0 text-accent" />
                  <h2
                    id="new-payment-modal-title"
                    className="text-base font-semibold tracking-tight text-ink"
                  >
                    New payment request
                  </h2>
                </div>
                <button
                  type="button"
                  disabled={creating}
                  onClick={() => setCreateModalOpen(false)}
                  aria-label="Close new payment request dialog"
                  className="text-muted transition-colors hover:text-ink disabled:opacity-50"
                >
                  <X size={18} />
                </button>
              </div>

              {createError && (
                <div
                  role="alert"
                  className="mt-4 flex items-start gap-2 rounded-md border border-danger-line bg-danger-soft px-3 py-2.5 text-xs text-danger"
                >
                  <AlertCircle size={14} className="mt-0.5 shrink-0" />
                  <span>{createError}</span>
                </div>
              )}

              <form onSubmit={handleCreateSubmit} className="mt-4 space-y-4">
                <div>
                  <label
                    htmlFor="intent-amount"
                    className="mb-1.5 flex items-center justify-between text-xs font-medium text-ink"
                  >
                    <span>Amount (VND)</span>
                    <span className="tabular-mono text-accent">
                      {formatVnd(amountInput.replace(/[^\d]/g, '') || '0')}
                    </span>
                  </label>
                  <input
                    id="intent-amount"
                    type="text"
                    inputMode="numeric"
                    value={amountInput}
                    onFocus={() => {
                      if (createError) setCreateError('');
                    }}
                    onChange={(e) => {
                      setAmountInput(e.target.value.replace(/[^\d]/g, ''));
                      if (createError) setCreateError('');
                    }}
                    placeholder="100000"
                    className="tabular-mono w-full rounded-md border border-line bg-[var(--input-bg)] px-3.5 py-2.5 text-sm text-ink placeholder:text-muted-subtle focus:border-accent focus:outline-none"
                  />
                  <div className="mt-2 flex flex-wrap gap-1.5">
                    {PRESET_AMOUNTS.map((preset) => (
                      <button
                        key={preset}
                        type="button"
                        onClick={() => {
                          setAmountInput(preset);
                          if (createError) setCreateError('');
                        }}
                        className={`tabular-mono rounded border px-2 py-1 text-[11px] transition-colors ${
                          amountInput === preset
                            ? 'border-accent-line bg-accent-soft text-accent'
                            : 'border-line bg-bg text-muted hover:text-ink'
                        }`}
                      >
                        {formatVnd(preset)}
                      </button>
                    ))}
                  </div>
                </div>

                <div>
                  <label
                    htmlFor="intent-desc"
                    className="mb-1.5 block text-xs font-medium text-ink"
                  >
                    Order note (optional)
                  </label>
                  <input
                    id="intent-desc"
                    type="text"
                    maxLength={140}
                    value={description}
                    onFocus={() => {
                      if (createError) setCreateError('');
                    }}
                    onChange={(e) => {
                      setDescription(e.target.value);
                      if (createError) setCreateError('');
                    }}
                    placeholder="Order #1042 — Specialty coffee pack"
                    className="w-full rounded-md border border-line bg-[var(--input-bg)] px-3.5 py-2 text-sm text-ink placeholder:text-muted-subtle focus:border-accent focus:outline-none"
                  />
                </div>

                <div>
                  <div className="mb-2 text-xs font-medium text-ink">Checkout method</div>
                  <div className="space-y-2">
                    {railPolicies.map(({ rail: r, label, policy }) => {
                      const active = rail === r;
                      return (
                        <button
                          key={r}
                          type="button"
                          disabled={!policy.selectable}
                          onClick={() => {
                            setRail(r);
                            if (createError) setCreateError('');
                          }}
                          className={`flex w-full flex-col rounded-md border px-3.5 py-2.5 text-left transition-colors ${
                            !policy.selectable
                              ? 'cursor-not-allowed border-line bg-surface-2 opacity-55'
                              : active
                                ? 'border-accent-line bg-accent-soft'
                                : 'border-line bg-bg hover:border-line-strong'
                          }`}
                        >
                          <div className="flex items-center justify-between gap-2">
                            <span className="text-xs font-semibold text-ink">{label}</span>
                            <span
                              className={`text-[10px] font-medium ${
                                policy.status === 'ENABLED'
                                  ? 'text-success'
                                  : !policy.selectable
                                    ? 'text-muted'
                                    : 'text-warning'
                              }`}
                            >
                              {policy.status === 'ENABLED'
                                ? 'Verified'
                                : !policy.selectable
                                  ? 'Unavailable'
                                  : 'Unverified'}
                            </span>
                          </div>
                          {policy.note && (
                            <span className="mt-1 text-[11px] text-muted">{policy.note}</span>
                          )}
                        </button>
                      );
                    })}
                  </div>
                </div>

                <div className="flex items-center justify-end gap-2.5 pt-2">
                  <button
                    type="button"
                    disabled={creating}
                    onClick={() => setCreateModalOpen(false)}
                    className="rounded-md border border-line bg-surface-2 px-4 py-2 text-xs font-medium text-ink transition-colors hover:border-line-strong"
                  >
                    Cancel
                  </button>
                  <button
                    type="submit"
                    disabled={creating}
                    className="inline-flex items-center justify-center gap-2 rounded-md bg-action px-4 py-2 text-xs font-semibold text-action-ink transition-colors hover:bg-action-hover disabled:opacity-60"
                  >
                    {creating ? (
                      <>
                        <Loader2 size={14} className="animate-spin" />
                        <span>Creating…</span>
                      </>
                    ) : (
                      <>
                        <CreditCard size={14} />
                        <span>Create request</span>
                      </>
                    )}
                  </button>
                </div>
              </form>
            </motion.div>
          </motion.div>
        )}
      </AnimatePresence>
    </MotionPage>
  );
}
