import {
  AlertCircle,
  ArrowRight,
  Building2,
  CheckCircle2,
  CreditCard,
  FlaskConical,
  Loader2,
  MailCheck,
  PlugZap,
  Plus,
  Radio,
  ShieldCheck,
  Users,
  X,
} from 'lucide-react';
import { AnimatePresence, motion } from 'motion/react';
import { type FormEvent, useEffect, useState } from 'react';
import { Link, useSearchParams } from 'react-router-dom';
import { FG_EASE, FG_SPRING, MotionItem, MotionPage } from '../components/MotionPrimitives';
import { RoleIcon } from '../components/RoleIcon';
import {
  fetchProviderCapabilities,
  v1CreateWorkspace,
  v1FetchMe,
  v1RedeemInvitation,
} from '../lib/flowguard-api';
import {
  getRoleLabel,
  getRolePermissions,
  toFriendlyErrorMessage,
} from '../lib/flowguard-domain';
import { useAuthStore } from '../store/auth.store';
import { useUiStore } from '../store/ui.store';
import type { ProviderCapabilityItem } from '../types';

export function WorkspaceOverviewPage() {
  const [searchParams, setSearchParams] = useSearchParams();
  const user = useAuthStore((s) => s.user);
  const activeWorkspaceId = useAuthStore((s) => s.activeWorkspaceId);
  const environmentMode = useAuthStore((s) => s.environmentMode);
  const setUser = useAuthStore((s) => s.setUser);
  const setActiveWorkspaceId = useAuthStore((s) => s.setActiveWorkspaceId);
  const showToast = useUiStore((s) => s.showToast);

  const [createModalOpen, setCreateModalOpen] = useState(
    searchParams.get('newWorkspace') === '1',
  );
  const [workspacesModalOpen, setWorkspacesModalOpen] = useState(false);
  const [wsName, setWsName] = useState('');
  const [wsSlug, setWsSlug] = useState('');
  const [wsTimezone, setWsTimezone] = useState('Asia/Ho_Chi_Minh');
  const [creating, setCreating] = useState(false);
  const [createError, setCreateError] = useState('');

  const [capabilities, setCapabilities] = useState<ProviderCapabilityItem[]>([]);
  const [loadingCaps, setLoadingCaps] = useState(false);

  const [inviteTokens, setInviteTokens] = useState<Record<string, string>>({});
  const [redeemingId, setRedeemingId] = useState<string | null>(null);
  const [redeemError, setRedeemError] = useState('');

  useEffect(() => {
    if (searchParams.get('newWorkspace') === '1') {
      setCreateModalOpen(true);
    }
  }, [searchParams]);

  useEffect(() => {
    if (!workspacesModalOpen && !createModalOpen) return;
    const handleKeyDown = (event: KeyboardEvent) => {
      if (event.key !== 'Escape') return;
      if (workspacesModalOpen) setWorkspacesModalOpen(false);
      if (createModalOpen && !creating) {
        setCreateModalOpen(false);
        if (searchParams.has('newWorkspace')) {
          const next = new URLSearchParams(searchParams);
          next.delete('newWorkspace');
          setSearchParams(next, { replace: true });
        }
      }
    };
    document.addEventListener('keydown', handleKeyDown);
    return () => document.removeEventListener('keydown', handleKeyDown);
  }, [workspacesModalOpen, createModalOpen, creating, searchParams, setSearchParams]);

  useEffect(() => {
    let cancelled = false;
    setLoadingCaps(true);
    fetchProviderCapabilities(environmentMode)
      .then((items) => {
        if (!cancelled) setCapabilities(items);
      })
      .catch(() => {
        if (!cancelled) setCapabilities([]);
      })
      .finally(() => {
        if (!cancelled) setLoadingCaps(false);
      });
    return () => {
      cancelled = true;
    };
  }, [environmentMode]);

  if (!user) return null;

  const activeMemberships = user.memberships.filter((m) => m.status === 'ACTIVE');
  const pendingInvites = user.memberships.filter((m) => m.status === 'INVITED');
  const activeMembership =
    activeMemberships.find((m) => m.workspaceId === activeWorkspaceId) ??
    activeMemberships[0] ??
    null;

  const perms = getRolePermissions(activeMembership?.roles ?? [], user.role);
  const enabledCount = capabilities.filter((c) => c.availability === 'ENABLED').length;
  const unverifiedCount = capabilities.filter((c) => c.availability === 'UNVERIFIED').length;
  const blockedCount = capabilities.filter((c) => c.availability === 'BLOCKED').length;

  const handleCreateWorkspace = async (event: FormEvent) => {
    event.preventDefault();
    setCreateError('');
    const cleanName = wsName.trim();
    const cleanSlug = wsSlug.trim().toLowerCase();

    if (cleanName.length < 2) {
      setCreateError('Enter a workspace name (at least 2 characters).');
      return;
    }

    setCreating(true);
    try {
      const created = await v1CreateWorkspace({
        name: cleanName,
        slug: cleanSlug || undefined,
        timezone: wsTimezone.trim() || 'Asia/Ho_Chi_Minh',
      });
      const updatedUser = await v1FetchMe();
      setUser(updatedUser);
      setActiveWorkspaceId(created.workspace.id);
      setWsName('');
      setWsSlug('');
      setCreateModalOpen(false);
      if (searchParams.has('newWorkspace')) {
        const next = new URLSearchParams(searchParams);
        next.delete('newWorkspace');
        setSearchParams(next, { replace: true });
      }
      showToast(`Workspace "${created.workspace.name}" is ready`);
    } catch (err) {
      setCreateError(
        toFriendlyErrorMessage(err, 'Could not create the workspace right now. Please try again.'),
      );
    } finally {
      setCreating(false);
    }
  };

  const handleRedeemPending = async (workspaceId: string) => {
    const token = (inviteTokens[workspaceId] ?? '').trim();
    if (token.length < 16) {
      setRedeemError('Paste the invitation code sent to you by the workspace owner.');
      return;
    }

    setRedeemError('');
    setRedeemingId(workspaceId);
    try {
      await v1RedeemInvitation(workspaceId, token);
      const updatedUser = await v1FetchMe();
      setUser(updatedUser);
      setActiveWorkspaceId(workspaceId);
      setInviteTokens((prev) => ({ ...prev, [workspaceId]: '' }));
      showToast('Invitation accepted — workspace added');
    } catch (err) {
      setRedeemError(
        toFriendlyErrorMessage(err, 'Could not accept that invitation. Check the code and try again.'),
      );
    } finally {
      setRedeemingId(null);
    }
  };

  const closeCreateModal = () => {
    if (creating) return;
    setCreateModalOpen(false);
    setCreateError('');
    if (searchParams.has('newWorkspace')) {
      const next = new URLSearchParams(searchParams);
      next.delete('newWorkspace');
      setSearchParams(next, { replace: true });
    }
  };

  const renderOnboardingCreateCard = () => (
    <section className="rounded-lg border border-line bg-surface p-6">
      <div>
        <p className="tabular-mono text-[11px] font-medium tracking-[0.12em] text-accent uppercase">
          First step
        </p>
        <h2 className="mt-1 text-lg font-semibold tracking-tight text-ink">
          Create your merchant workspace
        </h2>
        <p className="mt-1 text-sm text-muted">
          Every workspace keeps its own team roles, payment links, and Sandbox settings
          completely isolated.
        </p>
      </div>

      {createError && (
        <div
          role="alert"
          className="mt-4 flex items-start gap-2 rounded-md border border-danger-line bg-danger-soft px-3.5 py-2.5 text-xs text-danger"
        >
          <AlertCircle size={15} className="mt-0.5 shrink-0" />
          <span>{createError}</span>
        </div>
      )}

      <form onSubmit={handleCreateWorkspace} className="mt-5 grid grid-cols-1 gap-4 md:grid-cols-12">
        <div className="md:col-span-5">
          <label htmlFor="ws-name" className="mb-1.5 block text-xs font-medium text-ink">
            Business or shop name
          </label>
          <input
            id="ws-name"
            type="text"
            value={wsName}
            onFocus={() => {
              if (createError) setCreateError('');
            }}
            onChange={(e) => {
              setWsName(e.target.value);
              if (createError) setCreateError('');
            }}
            placeholder="Saigon Coffee Roasters"
            className="w-full rounded-md border border-line bg-[var(--input-bg)] px-3.5 py-2.5 text-sm text-ink placeholder:text-muted-subtle focus:border-accent focus:outline-none"
          />
        </div>
        <div className="md:col-span-4">
          <label htmlFor="ws-slug" className="mb-1.5 block text-xs font-medium text-ink">
            Short handle (optional)
          </label>
          <input
            id="ws-slug"
            type="text"
            value={wsSlug}
            onFocus={() => {
              if (createError) setCreateError('');
            }}
            onChange={(e) => {
              setWsSlug(e.target.value);
              if (createError) setCreateError('');
            }}
            placeholder="saigon-coffee"
            className="tabular-mono w-full rounded-md border border-line bg-[var(--input-bg)] px-3.5 py-2.5 text-sm text-ink placeholder:text-muted-subtle focus:border-accent focus:outline-none"
          />
        </div>
        <div className="md:col-span-3">
          <label htmlFor="ws-tz" className="mb-1.5 block text-xs font-medium text-ink">
            Timezone
          </label>
          <input
            id="ws-tz"
            type="text"
            value={wsTimezone}
            onFocus={() => {
              if (createError) setCreateError('');
            }}
            onChange={(e) => {
              setWsTimezone(e.target.value);
              if (createError) setCreateError('');
            }}
            className="tabular-mono w-full rounded-md border border-line bg-[var(--input-bg)] px-3.5 py-2.5 text-sm text-ink focus:border-accent focus:outline-none"
          />
        </div>

        <div className="flex items-center justify-between gap-4 pt-1 md:col-span-12">
          <span className="text-xs text-muted">
            Starts in Sandbox mode automatically with you assigned as Owner.
          </span>
          <button
            type="submit"
            disabled={creating}
            className="inline-flex items-center gap-2 rounded-md bg-action px-4 py-2.5 text-sm font-semibold text-action-ink transition-colors hover:bg-action-hover disabled:opacity-60"
          >
            {creating ? (
              <>
                <Loader2 size={15} className="animate-spin" />
                <span>Creating…</span>
              </>
            ) : (
              <>
                <Plus size={15} />
                <span>Create workspace</span>
              </>
            )}
          </button>
        </div>
      </form>
    </section>
  );

  return (
    <MotionPage className="space-y-6">
      {/* Header */}
      <MotionItem className="flex flex-wrap items-end justify-between gap-4">
        <div>
          <p className="tabular-mono text-[11px] font-medium tracking-[0.12em] text-muted-subtle uppercase">
            Workspace Overview
          </p>
          <h1 className="mt-1 text-2xl font-semibold tracking-tight text-ink sm:text-3xl">
            {activeMembership ? activeMembership.workspace.name : `Welcome, ${user.fullName}`}
          </h1>
          <p className="mt-1 text-sm text-muted">
            {activeMembership
              ? `Operating in ${environmentMode === 'LIVE' ? 'Live' : 'Sandbox'} mode · Timezone ${activeMembership.workspace.timezone}`
              : 'Set up your first merchant workspace or accept a teammate’s invitation below.'}
          </p>
        </div>

        {activeMembership && (
          <div className="flex items-center gap-3">
            <motion.button
              type="button"
              whileHover={{ y: -1 }}
              whileTap={{ scale: 0.92 }}
              transition={FG_SPRING}
              onClick={() => setWorkspacesModalOpen(true)}
              aria-label="All your workspaces"
              title="All your workspaces"
              className="inline-flex h-9 w-9 items-center justify-center text-muted transition-colors hover:text-ink"
            >
              <Building2 size={19} />
            </motion.button>

            <button
              type="button"
              onClick={() => {
                setCreateError('');
                setCreateModalOpen(true);
              }}
              className="inline-flex items-center gap-2 rounded-md border border-line bg-surface px-3.5 py-2 text-xs font-semibold text-ink transition-colors hover:border-line-strong hover:bg-surface-2"
            >
              <Plus size={15} className="text-accent" />
              <span>New workspace</span>
            </button>
          </div>
        )}
      </MotionItem>

      {/* Pending Invitations Banner */}
      {pendingInvites.length > 0 && (
        <MotionItem>
          <section className="rounded-lg border border-accent-line bg-accent-soft p-5">
            <div className="flex items-center gap-2 text-sm font-semibold text-ink">
              <MailCheck size={17} className="text-accent" />
              <span>
                You have {pendingInvites.length} pending workspace invitation
                {pendingInvites.length > 1 ? 's' : ''}
              </span>
            </div>
            {redeemError && (
              <p className="mt-2 text-xs text-danger">{redeemError}</p>
            )}
            <div className="mt-3 space-y-3">
              {pendingInvites.map((invite) => (
                <div
                  key={invite.id}
                  className="flex flex-col gap-3 rounded-md border border-line bg-surface p-4 md:flex-row md:items-center md:justify-between"
                >
                  <div>
                    <div className="text-sm font-semibold text-ink">{invite.workspace.name}</div>
                    <div className="mt-0.5 text-xs text-muted">
                      Invited roles: {invite.roles.map(getRoleLabel).join(', ')}
                    </div>
                  </div>
                  <div className="flex flex-col gap-2 sm:flex-row">
                    <input
                      type="text"
                      value={inviteTokens[invite.workspaceId] ?? ''}
                      onFocus={() => {
                        if (redeemError) setRedeemError('');
                      }}
                      onChange={(e) => {
                        setInviteTokens((prev) => ({
                          ...prev,
                          [invite.workspaceId]: e.target.value,
                        }));
                        if (redeemError) setRedeemError('');
                      }}
                      placeholder="Paste invitation code"
                      className="tabular-mono rounded-md border border-line bg-[var(--input-bg)] px-3 py-2 text-xs text-ink placeholder:text-muted-subtle focus:border-accent focus:outline-none sm:w-64"
                    />
                    <button
                      type="button"
                      disabled={redeemingId === invite.workspaceId}
                      onClick={() => handleRedeemPending(invite.workspaceId)}
                      className="inline-flex items-center justify-center gap-1.5 rounded-md bg-action px-3.5 py-2 text-xs font-semibold text-action-ink transition-colors hover:bg-action-hover disabled:opacity-60"
                    >
                      {redeemingId === invite.workspaceId ? (
                        <Loader2 size={14} className="animate-spin" />
                      ) : (
                        <CheckCircle2 size={14} />
                      )}
                      <span>Accept invite</span>
                    </button>
                  </div>
                </div>
              ))}
            </div>
          </section>
        </MotionItem>
      )}

      {/* First-Run Onboarding Form (only when user has zero workspaces) */}
      {!activeMembership && (
        <MotionItem>{renderOnboardingCreateCard()}</MotionItem>
      )}

      {/* Active Workspace Operational Grid (asymmetric 7/5 layout, not 3 identical cards) */}
      {activeMembership && (
        <>
          <MotionItem className="grid grid-cols-1 gap-4 lg:grid-cols-12">
            {/* Primary Operational Readiness Panel (7 cols) */}
            <div className="rounded-lg border border-line bg-surface p-6 lg:col-span-7">
              <div className="flex items-center justify-between gap-3">
                <div className="flex items-center gap-2 text-xs font-medium tracking-[0.08em] text-muted-subtle uppercase">
                  {environmentMode === 'LIVE' ? (
                    <Radio size={15} className="text-danger" />
                  ) : (
                    <FlaskConical size={15} className="text-warning" />
                  )}
                  <span>SePay Readiness · {environmentMode === 'LIVE' ? 'Live' : 'Sandbox'}</span>
                </div>
                <Link
                  to="/setup"
                  className="inline-flex items-center gap-1 text-xs font-medium text-accent hover:underline"
                >
                  <span>Inspect all</span>
                  <ArrowRight size={13} />
                </Link>
              </div>

              {loadingCaps ? (
                <div className="mt-6 flex items-center gap-2 text-sm text-muted">
                  <Loader2 size={16} className="animate-spin" />
                  <span>Checking SePay service status…</span>
                </div>
              ) : capabilities.length === 0 ? (
                <div className="mt-5 rounded-md border border-line bg-surface-2 p-4">
                  <div className="text-sm font-semibold text-ink">
                    No connection check recorded yet
                  </div>
                  <p className="mt-1 text-xs leading-relaxed text-muted">
                    Open Integrations to inspect your SePay connections or run a read-only
                    verification check in {environmentMode === 'LIVE' ? 'Live' : 'Sandbox'} mode.
                  </p>
                </div>
              ) : (
                <div className="mt-5 grid grid-cols-3 gap-3">
                  <div className="rounded-md border border-line bg-bg p-4">
                    <div className="text-xs text-muted">Enabled</div>
                    <div className="tabular-mono mt-1 text-2xl font-semibold text-success">
                      {enabledCount}
                    </div>
                  </div>
                  <div className="rounded-md border border-line bg-bg p-4">
                    <div className="text-xs text-muted">Needs verification</div>
                    <div className="tabular-mono mt-1 text-2xl font-semibold text-warning">
                      {unverifiedCount}
                    </div>
                  </div>
                  <div className="rounded-md border border-line bg-bg p-4">
                    <div className="text-xs text-muted">Unavailable</div>
                    <div className="tabular-mono mt-1 text-2xl font-semibold text-muted">
                      {blockedCount}
                    </div>
                  </div>
                </div>
              )}

              <p className="mt-4 text-xs leading-relaxed text-muted">
                Features without an active SePay entitlement remain clearly marked unavailable
                rather than simulated.
              </p>
            </div>

            {/* Workspace Identity & Access Panel (5 cols) */}
            <div className="flex flex-col justify-between rounded-lg border border-line bg-surface p-6 lg:col-span-5">
              <div>
                <div className="flex items-center gap-2 text-xs font-medium tracking-[0.08em] text-muted-subtle uppercase">
                  <ShieldCheck size={15} className="text-accent" />
                  <span>Your Access</span>
                </div>
                <div className="mt-3 flex flex-wrap gap-2">
                  {activeMembership.roles.map((role) => (
                    <span
                      key={role}
                      className="inline-flex items-center gap-1.5 rounded-md border border-accent-line bg-accent-soft px-2.5 py-1 text-xs font-semibold text-accent"
                    >
                      <RoleIcon role={role} size={13} />
                      <span>{getRoleLabel(role)}</span>
                    </span>
                  ))}
                </div>
                <dl className="mt-5 space-y-2.5 border-t border-line pt-4 text-xs">
                  <div className="flex items-center justify-between gap-2">
                    <dt className="text-muted">Workspace handle</dt>
                    <dd className="tabular-mono font-medium text-ink">
                      {activeMembership.workspace.slug}
                    </dd>
                  </div>
                  <div className="flex items-center justify-between gap-2">
                    <dt className="text-muted">Active workspaces</dt>
                    <dd className="tabular-mono font-medium text-ink">
                      {activeMemberships.length}
                    </dd>
                  </div>
                  <div className="flex items-center justify-between gap-2">
                    <dt className="text-muted">Collection access</dt>
                    <dd className="font-medium text-ink">
                      {perms.canCreateIntent
                        ? 'Create & share links'
                        : perms.canViewCollections
                          ? 'Read-only lookup'
                          : 'Restricted'}
                    </dd>
                  </div>
                </dl>
              </div>
            </div>
          </MotionItem>

          {/* Action Links Row */}
          <MotionItem className="grid grid-cols-1 gap-4 md:grid-cols-12">
            <Link
              to="/collections"
              className="group flex items-start justify-between gap-4 rounded-lg border border-line bg-surface p-5 transition-colors hover:border-line-strong hover:bg-surface-2 md:col-span-5"
            >
              <div>
                <div className="flex items-center gap-2 text-sm font-semibold text-ink">
                  <CreditCard size={17} className="text-accent" />
                  <span>Payment Collections</span>
                </div>
                <p className="mt-1.5 text-xs leading-relaxed text-muted">
                  Create hosted SePay payment requests, share expiring customer links, and verify
                  settlement status.
                </p>
              </div>
              <ArrowRight
                size={16}
                className="mt-0.5 shrink-0 text-muted transition-transform group-hover:translate-x-0.5 group-hover:text-ink"
              />
            </Link>

            <Link
              to="/team"
              className="group flex items-start justify-between gap-4 rounded-lg border border-line bg-surface p-5 transition-colors hover:border-line-strong hover:bg-surface-2 md:col-span-4"
            >
              <div>
                <div className="flex items-center gap-2 text-sm font-semibold text-ink">
                  <Users size={17} className="text-accent" />
                  <span>Team &amp; Permissions</span>
                </div>
                <p className="mt-1.5 text-xs leading-relaxed text-muted">
                  Invite staff, assign workspace roles, or redeem a workspace invitation.
                </p>
              </div>
              <ArrowRight
                size={16}
                className="mt-0.5 shrink-0 text-muted transition-transform group-hover:translate-x-0.5 group-hover:text-ink"
              />
            </Link>

            <Link
              to="/setup"
              className="group flex items-start justify-between gap-4 rounded-lg border border-line bg-surface p-5 transition-colors hover:border-line-strong hover:bg-surface-2 md:col-span-3"
            >
              <div>
                <div className="flex items-center gap-2 text-sm font-semibold text-ink">
                  <PlugZap size={17} className="text-accent" />
                  <span>Service Setup</span>
                </div>
                <p className="mt-1.5 text-xs leading-relaxed text-muted">
                  Review connected SePay services and verified capabilities.
                </p>
              </div>
              <ArrowRight
                size={16}
                className="mt-0.5 shrink-0 text-muted transition-transform group-hover:translate-x-0.5 group-hover:text-ink"
              />
            </Link>
          </MotionItem>
        </>
      )}

      {/* Add Another Merchant Workspace Modal */}
      <AnimatePresence>
        {createModalOpen && activeMembership && (
          <motion.div
            initial={{ opacity: 0 }}
            animate={{ opacity: 1 }}
            exit={{ opacity: 0 }}
            transition={{ duration: 0.16, ease: FG_EASE }}
            onClick={closeCreateModal}
            className="fixed inset-0 z-50 grid place-items-center bg-black/60 p-4 backdrop-blur-xs"
          >
            <motion.div
              role="dialog"
              aria-modal="true"
              aria-labelledby="create-workspace-modal-title"
              initial={{ opacity: 0, y: 12, scale: 0.98 }}
              animate={{ opacity: 1, y: 0, scale: 1 }}
              exit={{ opacity: 0, y: 8, scale: 0.98 }}
              transition={{ duration: 0.18, ease: FG_EASE }}
              onClick={(e) => e.stopPropagation()}
              className="w-full max-w-md rounded-lg border border-line-strong bg-surface p-6"
              style={{ boxShadow: 'var(--float-shadow)' }}
            >
              <div className="flex items-center justify-between gap-3 border-b border-line pb-4">
                <div className="flex items-center gap-2.5">
                  <Plus size={17} className="shrink-0 text-accent" />
                  <h2
                    id="create-workspace-modal-title"
                    className="text-base font-semibold tracking-tight text-ink"
                  >
                    Add another merchant workspace
                  </h2>
                </div>
                <button
                  type="button"
                  disabled={creating}
                  onClick={closeCreateModal}
                  aria-label="Close new workspace dialog"
                  className="text-muted transition-colors hover:text-ink disabled:opacity-50"
                >
                  <X size={18} />
                </button>
              </div>

              {createError && (
                <div
                  role="alert"
                  className="mt-4 flex items-start gap-2 rounded-md border border-danger-line bg-danger-soft px-3.5 py-2.5 text-xs text-danger"
                >
                  <AlertCircle size={15} className="mt-0.5 shrink-0" />
                  <span>{createError}</span>
                </div>
              )}

              <form onSubmit={handleCreateWorkspace} className="mt-4 space-y-4">
                <div>
                  <label
                    htmlFor="modal-ws-name"
                    className="mb-1.5 block text-xs font-medium text-ink"
                  >
                    Business or shop name
                  </label>
                  <input
                    id="modal-ws-name"
                    type="text"
                    value={wsName}
                    onFocus={() => {
                      if (createError) setCreateError('');
                    }}
                    onChange={(e) => {
                      setWsName(e.target.value);
                      if (createError) setCreateError('');
                    }}
                    placeholder="Saigon Coffee Roasters"
                    className="w-full rounded-md border border-line bg-[var(--input-bg)] px-3.5 py-2.5 text-sm text-ink placeholder:text-muted-subtle focus:border-accent focus:outline-none"
                  />
                </div>

                <div>
                  <label
                    htmlFor="modal-ws-slug"
                    className="mb-1.5 block text-xs font-medium text-ink"
                  >
                    Short handle (optional)
                  </label>
                  <input
                    id="modal-ws-slug"
                    type="text"
                    value={wsSlug}
                    onFocus={() => {
                      if (createError) setCreateError('');
                    }}
                    onChange={(e) => {
                      setWsSlug(e.target.value);
                      if (createError) setCreateError('');
                    }}
                    placeholder="saigon-coffee"
                    className="tabular-mono w-full rounded-md border border-line bg-[var(--input-bg)] px-3.5 py-2.5 text-sm text-ink placeholder:text-muted-subtle focus:border-accent focus:outline-none"
                  />
                </div>

                <div>
                  <label
                    htmlFor="modal-ws-tz"
                    className="mb-1.5 block text-xs font-medium text-ink"
                  >
                    Timezone
                  </label>
                  <input
                    id="modal-ws-tz"
                    type="text"
                    value={wsTimezone}
                    onFocus={() => {
                      if (createError) setCreateError('');
                    }}
                    onChange={(e) => {
                      setWsTimezone(e.target.value);
                      if (createError) setCreateError('');
                    }}
                    className="tabular-mono w-full rounded-md border border-line bg-[var(--input-bg)] px-3.5 py-2.5 text-sm text-ink focus:border-accent focus:outline-none"
                  />
                </div>

                <p className="text-xs text-muted">
                  Starts in Sandbox mode automatically with you assigned as Owner.
                </p>

                <div className="flex items-center justify-end gap-2.5 pt-1">
                  <button
                    type="button"
                    disabled={creating}
                    onClick={closeCreateModal}
                    className="rounded-md border border-line bg-surface-2 px-4 py-2 text-xs font-medium text-ink transition-colors hover:border-line-strong"
                  >
                    Cancel
                  </button>
                  <button
                    type="submit"
                    disabled={creating}
                    className="inline-flex items-center gap-2 rounded-md bg-action px-4 py-2 text-xs font-semibold text-action-ink transition-colors hover:bg-action-hover disabled:opacity-60"
                  >
                    {creating ? (
                      <>
                        <Loader2 size={14} className="animate-spin" />
                        <span>Creating…</span>
                      </>
                    ) : (
                      <>
                        <Plus size={14} />
                        <span>Create workspace</span>
                      </>
                    )}
                  </button>
                </div>
              </form>
            </motion.div>
          </motion.div>
        )}
      </AnimatePresence>

      {/* All Your Workspaces Modal */}
      <AnimatePresence>
        {workspacesModalOpen && (
          <motion.div
            initial={{ opacity: 0 }}
            animate={{ opacity: 1 }}
            exit={{ opacity: 0 }}
            transition={{ duration: 0.16, ease: FG_EASE }}
            onClick={() => setWorkspacesModalOpen(false)}
            className="fixed inset-0 z-50 grid place-items-center bg-black/60 p-4 backdrop-blur-xs"
          >
            <motion.div
              role="dialog"
              aria-modal="true"
              aria-labelledby="all-workspaces-modal-title"
              initial={{ opacity: 0, y: 12, scale: 0.98 }}
              animate={{ opacity: 1, y: 0, scale: 1 }}
              exit={{ opacity: 0, y: 8, scale: 0.98 }}
              transition={{ duration: 0.18, ease: FG_EASE }}
              onClick={(e) => e.stopPropagation()}
              className="max-h-[85svh] w-full max-w-md overflow-y-auto rounded-lg border border-line-strong bg-surface p-6"
              style={{ boxShadow: 'var(--float-shadow)' }}
            >
              <div className="flex items-center justify-between gap-3 border-b border-line pb-4">
                <div className="flex items-center gap-2.5">
                  <Building2 size={17} className="shrink-0 text-accent" />
                  <h2
                    id="all-workspaces-modal-title"
                    className="text-base font-semibold tracking-tight text-ink"
                  >
                    All your workspaces
                  </h2>
                </div>
                <button
                  type="button"
                  onClick={() => setWorkspacesModalOpen(false)}
                  aria-label="Close workspaces dialog"
                  className="text-muted transition-colors hover:text-ink"
                >
                  <X size={18} />
                </button>
              </div>

              {activeMemberships.length === 0 ? (
                <p className="mt-4 text-xs text-muted">
                  You have not joined any active workspaces yet.
                </p>
              ) : (
                <div className="mt-3 divide-y divide-line">
                  {activeMemberships.map((m) => {
                    const isCurrent = m.workspaceId === activeMembership?.workspaceId;
                    return (
                      <div
                        key={m.id}
                        className="flex flex-wrap items-center justify-between gap-3 py-3 first:pt-1 last:pb-1"
                      >
                        <div className="min-w-0">
                          <div className="truncate text-sm font-semibold text-ink">
                            {m.workspace.name}
                          </div>
                          <div className="mt-0.5 text-xs text-muted">
                            {m.roles.map(getRoleLabel).join(' · ')}
                          </div>
                        </div>
                        {isCurrent ? (
                          <span className="text-xs font-semibold text-accent">Active</span>
                        ) : (
                          <button
                            type="button"
                            onClick={() => {
                              setActiveWorkspaceId(m.workspaceId);
                              setWorkspacesModalOpen(false);
                              showToast(`Switched to ${m.workspace.name}`);
                            }}
                            className="rounded-md border border-line bg-surface-2 px-3 py-1.5 text-xs font-medium text-ink transition-colors hover:border-line-strong"
                          >
                            Switch
                          </button>
                        )}
                      </div>
                    );
                  })}
                </div>
              )}
            </motion.div>
          </motion.div>
        )}
      </AnimatePresence>
    </MotionPage>
  );
}
