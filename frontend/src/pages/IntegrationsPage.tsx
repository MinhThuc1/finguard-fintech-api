import {
  AlertCircle,
  Ban,
  CheckCircle2,
  ChevronDown,
  Clock3,
  CreditCard,
  FileText,
  KeyRound,
  Landmark,
  Link2,
  Loader2,
  RefreshCw,
  ShieldCheck,
  Volume2,
} from 'lucide-react';
import { AnimatePresence, motion } from 'motion/react';
import { useCallback, useEffect, useMemo, useState } from 'react';
import { FG_EASE, MotionItem, MotionPage } from '../components/MotionPrimitives';
import {
  fetchProviderCapabilities,
  fetchProviderConnections,
  probeProviderCapabilities,
} from '../lib/flowguard-api';
import {
  buildProviderServiceCards,
  getCapabilityStatusPresentation,
  getConnectionStatusPresentation,
  getRolePermissions,
  toFriendlyErrorMessage,
  type ProviderServiceCardModel,
} from '../lib/flowguard-domain';
import { formatDateTime } from '../lib/format';
import { useAuthStore } from '../store/auth.store';
import { useUiStore } from '../store/ui.store';
import type {
  ProviderCapabilityItem,
  ProviderConnectionItem,
  ProviderFamily,
} from '../types';

function renderFamilyIcon(family: ProviderFamily) {
  switch (family) {
    case 'BANKING_V2':
      return <Landmark size={17} className="shrink-0 text-accent" />;
    case 'PAYMENT_GATEWAY':
      return <CreditCard size={17} className="shrink-0 text-accent" />;
    case 'BANK_HUB':
      return <Link2 size={17} className="shrink-0 text-accent" />;
    case 'EINVOICE':
      return <FileText size={17} className="shrink-0 text-accent" />;
    case 'OAUTH2':
      return <KeyRound size={17} className="shrink-0 text-muted" />;
    case 'SPEAKER':
      return <Volume2 size={17} className="shrink-0 text-muted" />;
  }
}

function getCardBadge(status: ProviderServiceCardModel['connectionStatus']) {
  if (status === 'UNAVAILABLE') {
    return { label: 'Unavailable', tone: 'neutral' as const };
  }
  return getConnectionStatusPresentation(status);
}

export function IntegrationsPage() {
  const user = useAuthStore((s) => s.user);
  const activeWorkspaceId = useAuthStore((s) => s.activeWorkspaceId);
  const environmentMode = useAuthStore((s) => s.environmentMode);
  const showToast = useUiStore((s) => s.showToast);

  const [connections, setConnections] = useState<ProviderConnectionItem[]>([]);
  const [capabilities, setCapabilities] = useState<ProviderCapabilityItem[]>([]);
  const [loading, setLoading] = useState(true);
  const [probing, setProbing] = useState(false);
  const [error, setError] = useState('');
  const [expandedFamilies, setExpandedFamilies] = useState<Record<string, boolean>>({});

  const activeMembership =
    user?.memberships.find((m) => m.status === 'ACTIVE' && m.workspaceId === activeWorkspaceId) ??
    null;
  const perms = getRolePermissions(activeMembership?.roles ?? [], user?.role);

  const loadData = useCallback(async () => {
    setLoading(true);
    setError('');
    try {
      const [conns, caps] = await Promise.all([
        fetchProviderConnections(environmentMode),
        fetchProviderCapabilities(environmentMode),
      ]);
      setConnections(conns);
      setCapabilities(caps);
    } catch (err) {
      setError(toFriendlyErrorMessage(err, 'Could not load SePay setup status right now.'));
    } finally {
      setLoading(false);
    }
  }, [environmentMode]);

  useEffect(() => {
    void loadData();
  }, [loadData]);

  const handleRunProbe = async () => {
    setProbing(true);
    setError('');
    try {
      const result = await probeProviderCapabilities(environmentMode);
      showToast(
        `Check complete: ${result.summary.enabled} enabled, ${result.summary.unverified} pending, ${result.summary.blocked} unavailable`,
      );
      await loadData();
    } catch (err) {
      setError(
        toFriendlyErrorMessage(
          err,
          'Could not run the SePay connection check for this environment.',
        ),
      );
    } finally {
      setProbing(false);
    }
  };

  const toggleCard = (family: ProviderFamily) => {
    setExpandedFamilies((prev) => ({
      ...prev,
      [family]: !prev[family],
    }));
  };

  const serviceCards = useMemo(
    () => buildProviderServiceCards(connections, capabilities, environmentMode),
    [connections, capabilities, environmentMode],
  );

  const coreCards = useMemo(
    () => serviceCards.filter((card) => !card.isOptionalAddon),
    [serviceCards],
  );
  const optionalCards = useMemo(
    () => serviceCards.filter((card) => card.isOptionalAddon),
    [serviceCards],
  );

  const allCapabilities = useMemo(
    () => serviceCards.flatMap((card) => card.capabilities),
    [serviceCards],
  );
  const enabledCount = allCapabilities.filter((c) => c.availability === 'ENABLED').length;
  const unverifiedCount = allCapabilities.filter((c) => c.availability === 'UNVERIFIED').length;
  const blockedCount = allCapabilities.filter((c) => c.availability === 'BLOCKED').length;
  const hasServerReceipts = connections.length > 0 || capabilities.length > 0;

  const renderCollapsibleCard = (card: ProviderServiceCardModel) => {
    const connBadge = getCardBadge(card.connectionStatus);
    const isExpanded = Boolean(expandedFamilies[card.family]);

    return (
      <section
        key={card.family}
        className={`rounded-lg border border-line bg-surface ${
          card.isOptionalAddon ? 'opacity-90' : ''
        }`}
      >
        <button
          type="button"
          onClick={() => toggleCard(card.family)}
          aria-expanded={isExpanded}
          className="flex w-full items-start justify-between gap-4 px-5 py-4 text-left transition-colors hover:bg-[var(--rail-hover)]"
        >
          <div className="min-w-0 flex-1">
            <div className="flex flex-wrap items-center gap-2.5">
              {renderFamilyIcon(card.family)}
              <h2 className="text-sm font-semibold tracking-tight text-ink">{card.title}</h2>
              <span
                className={`rounded border px-2 py-0.5 text-[11px] font-medium ${
                  connBadge.tone === 'success'
                    ? 'border-success-line bg-success-soft text-success'
                    : connBadge.tone === 'warning'
                      ? 'border-warning-line bg-warning-soft text-warning'
                      : connBadge.tone === 'danger'
                        ? 'border-danger-line bg-danger-soft text-danger'
                        : 'border-line bg-surface-2 text-muted'
                }`}
              >
                {connBadge.label}
              </span>
            </div>
            <p className="mt-1.5 text-xs leading-relaxed text-muted">{card.summary}</p>
            <div className="mt-2.5 flex flex-wrap items-center gap-x-4 gap-y-1 text-[11px] text-muted-subtle">
              <span>{card.credentialLabel}</span>
              <span className="tabular-mono">
                {card.capabilities.length}{' '}
                {card.capabilities.length === 1 ? 'capability' : 'capabilities'}
              </span>
              <span className="tabular-mono">
                {card.lastVerifiedAt
                  ? `Checked ${formatDateTime(card.lastVerifiedAt)}`
                  : 'Not checked yet'}
              </span>
            </div>
          </div>

          <ChevronDown
            size={18}
            className={`mt-0.5 shrink-0 text-muted transition-transform duration-200 ${
              isExpanded ? 'rotate-180 text-ink' : ''
            }`}
          />
        </button>

        <AnimatePresence initial={false}>
          {isExpanded && (
            <motion.div
              key={`${card.family}-body`}
              initial={{ opacity: 0, height: 0 }}
              animate={{ opacity: 1, height: 'auto' }}
              exit={{ opacity: 0, height: 0 }}
              transition={{ duration: 0.2, ease: FG_EASE }}
              className="overflow-hidden border-t border-line"
            >
              <div className="divide-y divide-line">
                {card.capabilities.map((cap) => {
                  const statusBadge = getCapabilityStatusPresentation(cap.availability);
                  return (
                    <div
                      key={cap.capability}
                      className="flex flex-col gap-1.5 px-5 py-3.5 sm:flex-row sm:items-start sm:justify-between sm:gap-4"
                    >
                      <div className="min-w-0 flex-1">
                        <div className="flex flex-wrap items-center gap-2">
                          <span className="text-xs font-semibold text-ink">{cap.label}</span>
                          {cap.bankCode && (
                            <span className="tabular-mono rounded border border-line bg-surface-2 px-1.5 py-0.5 text-[10px] text-muted">
                              {cap.bankCode}
                              {cap.accountRef ? ` · ${cap.accountRef}` : ''}
                            </span>
                          )}
                        </div>
                        <p className="mt-1 text-xs leading-relaxed text-muted">{cap.reason}</p>
                      </div>

                      <div className="flex shrink-0 flex-col items-start gap-1 sm:items-end">
                        <span
                          className={`rounded border px-2 py-0.5 text-[11px] font-medium ${
                            statusBadge.tone === 'success'
                              ? 'border-success-line bg-success-soft text-success'
                              : statusBadge.tone === 'warning'
                                ? 'border-warning-line bg-warning-soft text-warning'
                                : 'border-line bg-surface-2 text-muted'
                          }`}
                        >
                          {statusBadge.label}
                        </span>
                        {cap.verifiedAt && (
                          <span className="tabular-mono text-[10px] text-muted-subtle">
                            {formatDateTime(cap.verifiedAt)}
                          </span>
                        )}
                      </div>
                    </div>
                  );
                })}
              </div>
            </motion.div>
          )}
        </AnimatePresence>
      </section>
    );
  };

  return (
    <MotionPage className="space-y-6">
      <MotionItem className="flex flex-wrap items-end justify-between gap-4">
        <div>
          <p className="tabular-mono text-[11px] font-medium tracking-[0.12em] text-muted-subtle uppercase">
            SePay Setup · {environmentMode === 'LIVE' ? 'Live' : 'Sandbox'}
          </p>
          <h1 className="mt-1 text-2xl font-semibold tracking-tight text-ink sm:text-3xl">
            Service Setup &amp; Capabilities
          </h1>
          <p className="mt-1 text-sm text-muted">
            Review verified SePay connections in{' '}
            <strong className="text-ink">
              {environmentMode === 'LIVE' ? 'Live mode' : 'Sandbox mode'}
            </strong>
            . Unavailable capabilities stay turned off rather than simulated.
          </p>
        </div>

        <div className="flex flex-wrap items-center gap-2">
          <button
            type="button"
            onClick={() => void loadData()}
            disabled={loading}
            className="inline-flex items-center gap-2 rounded-md border border-line bg-surface px-3.5 py-2 text-xs font-medium text-ink transition-colors hover:border-line-strong"
          >
            <RefreshCw size={14} className={loading ? 'animate-spin' : ''} />
            <span>Refresh</span>
          </button>

          {perms.canRunProviderProbe && (
            <button
              type="button"
              onClick={() => void handleRunProbe()}
              disabled={probing}
              className="inline-flex items-center gap-2 rounded-md bg-action px-4 py-2 text-xs font-semibold text-action-ink transition-colors hover:bg-action-hover disabled:opacity-60"
            >
              {probing ? (
                <>
                  <Loader2 size={14} className="animate-spin" />
                  <span>Checking SePay…</span>
                </>
              ) : (
                <>
                  <ShieldCheck size={14} />
                  <span>Run connection check</span>
                </>
              )}
            </button>
          )}
        </div>
      </MotionItem>

      {error && (
        <MotionItem>
          <div
            role="alert"
            className="flex items-start gap-2.5 rounded-md border border-danger-line bg-danger-soft px-4 py-3 text-xs text-danger"
          >
            <AlertCircle size={15} className="mt-0.5 shrink-0" />
            <span>{error}</span>
          </div>
        </MotionItem>
      )}

      {/* Inline Status Counters (number inline with label + bare semantic icons) */}
      <MotionItem className="grid grid-cols-1 gap-3 sm:grid-cols-3">
        <div className="flex items-center justify-between gap-3 rounded-lg border border-line bg-surface px-5 py-4">
          <span className="inline-flex items-center gap-2 text-xs font-medium text-muted">
            <CheckCircle2 size={15} className="shrink-0 text-success" />
            <span>Enabled</span>
          </span>
          <span className="tabular-mono text-2xl font-semibold text-success">{enabledCount}</span>
        </div>
        <div className="flex items-center justify-between gap-3 rounded-lg border border-line bg-surface px-5 py-4">
          <span className="inline-flex items-center gap-2 text-xs font-medium text-muted">
            <Clock3 size={15} className="shrink-0 text-warning" />
            <span>Needs check</span>
          </span>
          <span className="tabular-mono text-2xl font-semibold text-warning">
            {unverifiedCount}
          </span>
        </div>
        <div className="flex items-center justify-between gap-3 rounded-lg border border-line bg-surface px-5 py-4">
          <span className="inline-flex items-center gap-2 text-xs font-medium text-muted">
            <Ban size={15} className="shrink-0 text-muted" />
            <span>Unavailable</span>
          </span>
          <span className="tabular-mono text-2xl font-semibold text-muted">{blockedCount}</span>
        </div>
      </MotionItem>

      {!loading && !hasServerReceipts && (
        <MotionItem>
          <div className="flex flex-wrap items-center justify-between gap-3 rounded-md border border-warning-line bg-warning-soft px-4 py-3 text-xs text-warning">
            <span>
              No server verification check has been saved for{' '}
              <strong>{environmentMode === 'LIVE' ? 'Live' : 'Sandbox'}</strong> mode yet. The
              cards below show default availability until a check runs.
            </span>
          </div>
        </MotionItem>
      )}

      {loading ? (
        <MotionItem className="flex items-center gap-2 rounded-lg border border-line bg-surface px-5 py-10 text-sm text-muted">
          <Loader2 size={16} className="animate-spin" />
          <span>Loading SePay service setup…</span>
        </MotionItem>
      ) : (
        <>
          {/* Core 4 SePay Service Families — 1 collapsible card per row */}
          <MotionItem className="space-y-3">{coreCards.map(renderCollapsibleCard)}</MotionItem>

          {/* Optional / Access-Gated Add-On Families — 1 collapsible card per row */}
          <MotionItem className="space-y-3">
            <div className="text-xs font-medium tracking-[0.08em] text-muted-subtle uppercase">
              Optional &amp; Access-Gated Add-Ons
            </div>
            <div className="space-y-3">{optionalCards.map(renderCollapsibleCard)}</div>
          </MotionItem>
        </>
      )}
    </MotionPage>
  );
}
