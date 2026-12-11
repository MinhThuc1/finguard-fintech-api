import {
  AlertCircle,
  Ban,
  CheckCircle2,
  Clock3,
  FlaskConical,
  Loader2,
  PlugZap,
  Radio,
  RefreshCw,
  ShieldCheck,
} from 'lucide-react';
import { useCallback, useEffect, useMemo, useState } from 'react';
import { MotionItem, MotionPage } from '../components/MotionPrimitives';
import {
  fetchProviderCapabilities,
  fetchProviderConnections,
  probeProviderCapabilities,
} from '../lib/flowguard-api';
import {
  getCapabilityPresentation,
  getCapabilityStatusPresentation,
  getConnectionStatusPresentation,
  getFamilyLabel,
  getRolePermissions,
  toFriendlyCapabilityReason,
  toFriendlyErrorMessage,
} from '../lib/flowguard-domain';
import { formatDateTime } from '../lib/format';
import { useAuthStore } from '../store/auth.store';
import { useUiStore } from '../store/ui.store';
import type { ProviderCapabilityItem, ProviderConnectionItem } from '../types';

function formatCredentialStatus(credentialRef: string): string {
  if (credentialRef === 'BLOCKED') return 'Not supported yet';
  if (credentialRef === 'UNCONFIGURED') return 'Not configured';
  return 'Configured securely on server';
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
      setError(
        toFriendlyErrorMessage(err, 'Could not load SePay integration details right now.'),
      );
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

  const groupedCapabilities = useMemo(() => {
    const groups = new Map<string, ProviderCapabilityItem[]>();
    for (const item of capabilities) {
      const { group } = getCapabilityPresentation(item.capability);
      const list = groups.get(group) ?? [];
      list.push(item);
      groups.set(group, list);
    }
    return Array.from(groups.entries());
  }, [capabilities]);

  const enabledCount = capabilities.filter((c) => c.availability === 'ENABLED').length;
  const unverifiedCount = capabilities.filter((c) => c.availability === 'UNVERIFIED').length;
  const blockedCount = capabilities.filter((c) => c.availability === 'BLOCKED').length;

  return (
    <MotionPage className="space-y-6">
      <MotionItem className="flex flex-wrap items-end justify-between gap-4">
        <div>
          <p className="tabular-mono text-[11px] font-medium tracking-[0.12em] text-muted-subtle uppercase">
            SePay Provider Access · {environmentMode === 'LIVE' ? 'Live' : 'Sandbox'}
          </p>
          <h1 className="mt-1 text-2xl font-semibold tracking-tight text-ink sm:text-3xl">
            Integrations &amp; Capabilities
          </h1>
          <p className="mt-1 text-sm text-muted">
            See which SePay services are verified on your account in{' '}
            <strong className="text-ink">
              {environmentMode === 'LIVE' ? 'Live mode' : 'Sandbox mode'}
            </strong>
            . Unavailable features stay disabled rather than simulated.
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

      {/* Summary Bar */}
      <MotionItem className="grid grid-cols-1 gap-4 md:grid-cols-12">
        <div className="flex items-center justify-between rounded-lg border border-line bg-surface p-5 md:col-span-5">
          <div>
            <div className="text-xs text-muted">Active mode</div>
            <div className="mt-1 flex items-center gap-2 text-base font-semibold text-ink">
              {environmentMode === 'LIVE' ? (
                <Radio size={17} className="text-danger" />
              ) : (
                <FlaskConical size={17} className="text-warning" />
              )}
              <span>{environmentMode === 'LIVE' ? 'Live Environment' : 'Sandbox Environment'}</span>
            </div>
          </div>
          <span className="tabular-mono text-xs text-muted">
            {connections.length} service{connections.length === 1 ? '' : 's'}
          </span>
        </div>

        <div className="grid grid-cols-3 gap-3 md:col-span-7">
          <div className="rounded-lg border border-line bg-surface p-4">
            <div className="flex items-center gap-1.5 text-xs text-muted">
              <CheckCircle2 size={14} className="text-success" />
              <span>Enabled</span>
            </div>
            <div className="tabular-mono mt-1.5 text-2xl font-semibold text-success">
              {enabledCount}
            </div>
          </div>
          <div className="rounded-lg border border-line bg-surface p-4">
            <div className="flex items-center gap-1.5 text-xs text-muted">
              <Clock3 size={14} className="text-warning" />
              <span>Needs check</span>
            </div>
            <div className="tabular-mono mt-1.5 text-2xl font-semibold text-warning">
              {unverifiedCount}
            </div>
          </div>
          <div className="rounded-lg border border-line bg-surface p-4">
            <div className="flex items-center gap-1.5 text-xs text-muted">
              <Ban size={14} className="text-muted" />
              <span>Unavailable</span>
            </div>
            <div className="tabular-mono mt-1.5 text-2xl font-semibold text-muted">
              {blockedCount}
            </div>
          </div>
        </div>
      </MotionItem>

      {loading ? (
        <MotionItem className="flex items-center gap-2 rounded-lg border border-line bg-surface px-5 py-10 text-sm text-muted">
          <Loader2 size={16} className="animate-spin" />
          <span>Loading SePay connections and capabilities…</span>
        </MotionItem>
      ) : connections.length === 0 && capabilities.length === 0 ? (
        <MotionItem className="rounded-lg border border-line bg-surface p-8">
          <div className="flex items-center gap-2 text-base font-semibold text-ink">
            <PlugZap size={18} className="text-accent" />
            <span>
              No SePay connection check has been recorded for{' '}
              {environmentMode === 'LIVE' ? 'Live' : 'Sandbox'} mode yet
            </span>
          </div>
          <p className="mt-2 max-w-xl text-sm leading-relaxed text-muted">
            {perms.canRunProviderProbe
              ? 'Click "Run connection check" above to verify which SePay banking and checkout services are active on this server.'
              : 'Ask a platform administrator to run an initial connection check so your team can see verified SePay capabilities.'}
          </p>
        </MotionItem>
      ) : (
        <>
          {/* Connections List */}
          <MotionItem>
            <section className="rounded-lg border border-line bg-surface">
              <div className="border-b border-line px-5 py-4">
                <h2 className="text-sm font-semibold text-ink">Connected SePay Services</h2>
                <p className="mt-0.5 text-xs text-muted">
                  Credentials stay encrypted on the server and are never shown in the browser.
                </p>
              </div>
              <div className="divide-y divide-line">
                {connections.map((conn) => {
                  const badge = getConnectionStatusPresentation(conn.status);
                  return (
                    <div
                      key={conn.id}
                      className="flex flex-wrap items-center justify-between gap-3 px-5 py-3.5"
                    >
                      <div className="min-w-0">
                        <div className="text-sm font-semibold text-ink">
                          {getFamilyLabel(conn.family)}
                        </div>
                        <div className="mt-0.5 text-xs text-muted">
                          {formatCredentialStatus(conn.credentialRef)} · Last checked:{' '}
                          <span className="tabular-mono">{formatDateTime(conn.lastVerifiedAt)}</span>
                        </div>
                      </div>
                      <span
                        className={`rounded border px-2 py-0.5 text-[11px] font-medium ${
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
                  );
                })}
              </div>
            </section>
          </MotionItem>

          {/* Capability Matrix Grouped by Product Family */}
          <MotionItem className="space-y-4">
            {groupedCapabilities.map(([groupName, items]) => (
              <section key={groupName} className="rounded-lg border border-line bg-surface">
                <div className="border-b border-line px-5 py-3.5">
                  <h3 className="text-sm font-semibold text-ink">{groupName}</h3>
                </div>
                <div className="divide-y divide-line">
                  {items.map((cap) => {
                    const { label } = getCapabilityPresentation(cap.capability);
                    const statusBadge = getCapabilityStatusPresentation(cap.availability);
                    const friendlyReason = toFriendlyCapabilityReason(
                      cap.capability,
                      cap.availability,
                      cap.reason,
                    );
                    return (
                      <div
                        key={cap.id}
                        className="flex flex-col gap-2 px-5 py-3.5 sm:flex-row sm:items-start sm:justify-between sm:gap-6"
                      >
                        <div className="min-w-0 flex-1">
                          <div className="flex flex-wrap items-center gap-2">
                            <span className="text-sm font-medium text-ink">{label}</span>
                            {cap.bankCode && (
                              <span className="tabular-mono rounded border border-line bg-surface-2 px-1.5 py-0.5 text-[10px] text-muted">
                                {cap.bankCode}
                                {cap.accountRef ? ` · ${cap.accountRef}` : ''}
                              </span>
                            )}
                          </div>
                          <p className="mt-1 text-xs leading-relaxed text-muted">{friendlyReason}</p>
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
              </section>
            ))}
          </MotionItem>
        </>
      )}
    </MotionPage>
  );
}
