import {
  Activity,
  ArrowDownLeft,
  ArrowRight,
  ArrowUpRight,
  Copy,
  Eye,
  EyeOff,
  Lock,
  PlusCircle,
  QrCode,
  RefreshCw,
  ScanLine,
  Send,
  Users,
} from 'lucide-react';
import { AnimatePresence, motion } from 'motion/react';
import { useCallback, useEffect, useMemo, useState } from 'react';
import { Link } from 'react-router-dom';
import { ThemeToggleButton } from '../components/AppShell';
import { FG_EASE, FG_SPRING, MotionItem, MotionPage } from '../components/MotionPrimitives';
import CountUp from '../components/react-bits/CountUp';
import GlareHover from '../components/react-bits/GlareHover';
import ShinyText from '../components/react-bits/ShinyText';
import SpotlightCard from '../components/react-bits/SpotlightCard';
import { fetchWalletSummary, fetchWalletTransactions } from '../lib/finguard-api';
import { DEFAULT_VND_LIMITS, formatVnd, formatVndNumber, getInitials } from '../lib/format';
import { useAuthStore } from '../store/auth.store';
import { useUiStore } from '../store/ui.store';
import type { WalletLimits, WalletTransactionItem } from '../types';

export function WalletHomePage() {
  const user = useAuthStore((s) => s.user);
  const isStubSession = useAuthStore((s) => s.isStubSession);
  const setUser = useAuthStore((s) => s.setUser);
  const hideBalance = useUiStore((s) => s.hideBalance);
  const toggleHideBalance = useUiStore((s) => s.toggleHideBalance);
  const theme = useUiStore((s) => s.theme);
  const showToast = useUiStore((s) => s.showToast);

  const [syncing, setSyncing] = useState(false);
  const [recentTxs, setRecentTxs] = useState<WalletTransactionItem[]>([]);
  const [limits, setLimits] = useState<WalletLimits | null>(null);
  const [onboardingDismissed, setOnboardingDismissed] = useState(() =>
    typeof window !== 'undefined'
      ? window.localStorage.getItem('finguard-onboarding-dismissed') === 'true'
      : false,
  );

  const dismissOnboarding = () => {
    window.localStorage.setItem('finguard-onboarding-dismissed', 'true');
    setOnboardingDismissed(true);
  };

  const loadLiveWalletData = useCallback(
    async (showSyncedToast: boolean) => {
      if (isStubSession) {
        if (showSyncedToast) {
          showToast('Stub session active — showing local preview balance');
        }
        return;
      }

      setSyncing(true);
      try {
        const [summary, txPage] = await Promise.all([
          fetchWalletSummary(),
          fetchWalletTransactions({ page: 1, limit: 8 }),
        ]);
        const currentUser = useAuthStore.getState().user;
        if (currentUser) {
          setUser({ ...currentUser, wallet: summary.wallet });
        }
        setLimits(summary.limits);
        setRecentTxs(txPage.items);
        if (showSyncedToast) {
          showToast('Wallet balance synced');
        }
      } catch {
        if (showSyncedToast) {
          showToast('Unable to refresh wallet right now');
        }
      } finally {
        setSyncing(false);
      }
    },
    [isStubSession, setUser, showToast],
  );

  useEffect(() => {
    void loadLiveWalletData(false);
  }, [loadLiveWalletData]);

  const { moneyIn, moneyOut, quickContacts } = useMemo(() => {
    let totalIn = 0n;
    let totalOut = 0n;
    const contactMap = new Map<string, { walletId: string; fullName: string; email: string }>();

    for (const tx of recentTxs) {
      const amt = BigInt(tx.amount);
      if (tx.direction === 'CREDIT') {
        totalIn += amt;
      } else {
        totalOut += amt;
        if (tx.type === 'TRANSFER_OUT' && tx.counterparty && !contactMap.has(tx.counterparty.walletId)) {
          contactMap.set(tx.counterparty.walletId, tx.counterparty);
        }
      }
    }

    return {
      moneyIn: totalIn,
      moneyOut: totalOut,
      quickContacts: Array.from(contactMap.values()).slice(0, 4),
    };
  }, [recentTxs]);

  if (!user) return null;

  const wallet = user.wallet;
  const isFrozen = wallet?.status === 'FROZEN';
  const firstName = user.fullName.trim().split(/\s+/)[0] || user.fullName;
  const initials = getInitials(user.fullName);

  const rawBalanceBigInt = (() => {
    try {
      return BigInt(wallet?.balance ?? '0');
    } catch {
      return 0n;
    }
  })();

  const canAnimateCount =
    rawBalanceBigInt >= 0n && rawBalanceBigInt <= BigInt(Number.MAX_SAFE_INTEGER);

  const handleSync = () => {
    void loadLiveWalletData(true);
  };

  const handleCopyWalletId = async () => {
    if (!wallet?.id) return;
    try {
      await navigator.clipboard.writeText(wallet.id);
      showToast('Wallet ID copied');
    } catch {
      showToast('Copy unavailable in this browser');
    }
  };

  const coreActions = [
    { to: '/top-up', label: 'Top Up', icon: PlusCircle, locked: isFrozen },
    { to: '/transfer', label: 'Send', icon: Send, locked: isFrozen },
    { to: '/qr/scan', label: 'Scan', icon: ScanLine, locked: isFrozen },
    { to: '/qr/receive', label: 'My QR', icon: QrCode, locked: false },
  ] as const;

  return (
    <MotionPage className="mx-auto w-full max-w-[1080px] px-4 py-5 md:px-7 md:py-8">
      {/* Zone 1 · MoMo-Style Compact Profile Header */}
      <MotionItem>
        <header className="mb-5 flex flex-wrap items-center justify-between gap-3">
          <div className="flex min-w-0 items-center gap-3">
            <Link
              to="/me"
              aria-label="Open Me profile"
              className="tabular-mono inline-grid h-10 w-10 shrink-0 place-items-center rounded-xl border border-accent-line bg-accent-soft text-xs font-semibold text-accent transition-transform hover:scale-103"
            >
              {initials}
            </Link>
            <div className="min-w-0">
              <div className="flex items-center gap-2">
                <h1 className="m-0 truncate text-lg font-semibold tracking-[-0.025em] text-ink sm:text-2xl">
                  Good day, {firstName}
                </h1>
                <span
                  className={`hidden h-2 w-2 shrink-0 rounded-full sm:inline-block ${
                    isFrozen ? 'bg-danger' : 'bg-success'
                  }`}
                  title={isFrozen ? 'Wallet Frozen' : 'Wallet Active'}
                />
              </div>
              <p className="mt-0.5 truncate text-xs text-muted">{user.email}</p>
            </div>
          </div>

          <div className="flex items-center gap-2">
            <motion.button
              type="button"
              whileHover={{ y: -1 }}
              whileTap={{ scale: 0.96 }}
              transition={FG_SPRING}
              onClick={handleSync}
              disabled={syncing}
              aria-label="Sync wallet from server"
              className="inline-flex min-h-11 items-center gap-1.5 rounded-xl border border-line bg-surface-2 px-3 text-xs font-semibold whitespace-nowrap text-ink transition-colors hover:border-line-strong hover:bg-surface-3 disabled:opacity-60 sm:min-h-9"
            >
              <RefreshCw size={14} className={syncing ? 'animate-spin' : ''} />
              <span className="hidden min-[380px]:inline">{syncing ? 'Syncing…' : 'Sync'}</span>
            </motion.button>

            <div className="md:hidden">
              <ThemeToggleButton />
            </div>
          </div>
        </header>
      </MotionItem>

      {/* Asymmetric 2-Column Finance Workspace */}
      <div className="grid grid-cols-1 items-start gap-5 lg:grid-cols-[minmax(0,1.55fr)_minmax(296px,1fr)] lg:gap-6">
        {/* Primary Column */}
        <div className="flex min-w-0 flex-col gap-5">
          {/* Zone 2 · Balance Hero Card + Zone 3 · Iconic 4-Tile MoMo Core Action Strip */}
          <MotionItem>
            <SpotlightCard
              aria-label="Wallet balance and quick actions"
              theme={theme}
              spotlightColor={theme === 'dark' ? '#dfb45f' : '#c99738'}
              intensity={theme === 'dark' ? 0.16 : 0.13}
              spotlightSize={320}
              borderGlow={0.55}
              smoothing={0.22}
              className="fg-balance-card rounded-2xl! p-5! sm:p-6!"
            >
              <div className="flex flex-col gap-5">
                <div className="flex items-center justify-between gap-3">
                  <div className="flex items-center gap-1.5">
                    <span className="text-[13px] font-medium text-muted">Available Balance</span>
                    <motion.button
                      type="button"
                      whileTap={{ scale: 0.9 }}
                      onClick={toggleHideBalance}
                      aria-pressed={hideBalance}
                      aria-label={hideBalance ? 'Show balance' : 'Hide balance'}
                      className="inline-grid h-9 w-9 place-items-center rounded-lg text-muted transition-colors hover:bg-[var(--hover-wash)] hover:text-ink"
                    >
                      {hideBalance ? <EyeOff size={16} /> : <Eye size={16} />}
                    </motion.button>
                  </div>

                  <span
                    className={`tabular-mono inline-flex items-center gap-1.5 rounded-full border px-2.5 py-0.5 text-[11px] font-medium uppercase ${
                      isFrozen
                        ? 'border-danger-line bg-danger-soft text-danger'
                        : 'border-success-line bg-success-soft text-success'
                    }`}
                  >
                    <span
                      className={`h-1.5 w-1.5 rounded-full ${isFrozen ? 'bg-danger' : 'bg-success'}`}
                      aria-hidden="true"
                    />
                    {wallet?.status ?? 'ACTIVE'}
                  </span>
                </div>

                <div>
                  <div className="flex flex-wrap items-baseline gap-2.5">
                    <div className="tabular-mono text-[clamp(30px,4.2vw,44px)] leading-[1.08] font-semibold tracking-[-0.03em] text-ink">
                      <AnimatePresence mode="wait" initial={false}>
                        {hideBalance ? (
                          <motion.span
                            key="masked"
                            initial={{ opacity: 0, filter: 'blur(4px)' }}
                            animate={{ opacity: 1, filter: 'blur(0px)' }}
                            exit={{ opacity: 0, filter: 'blur(4px)' }}
                            transition={{ duration: 0.18, ease: FG_EASE }}
                            className="inline-block"
                          >
                            ••••••
                          </motion.span>
                        ) : (
                          <motion.span
                            key="visible"
                            initial={{ opacity: 0, filter: 'blur(4px)' }}
                            animate={{ opacity: 1, filter: 'blur(0px)' }}
                            exit={{ opacity: 0, filter: 'blur(4px)' }}
                            transition={{ duration: 0.2, ease: FG_EASE }}
                            className="inline-block"
                          >
                            {canAnimateCount ? (
                              <CountUp
                                to={Number(rawBalanceBigInt)}
                                separator=","
                                mode="roll"
                                duration={0.85}
                                easing="expo"
                                trigger="load"
                              />
                            ) : (
                              formatVndNumber(wallet?.balance)
                            )}
                          </motion.span>
                        )}
                      </AnimatePresence>
                    </div>
                    <span className="tabular-mono text-base font-medium text-muted">
                      {wallet?.currency ?? 'VND'}
                    </span>
                  </div>
                  <p className="tabular-mono mt-1.5 mb-0 text-[11px] text-muted-subtle">
                    Daily P2P cap: {formatVnd(DEFAULT_VND_LIMITS.transferDailyLimit)}
                  </p>
                </div>

                {/* Zone 3 · Minimalist 4-Column Quick Access Strip */}
                <div
                  aria-label="Core wallet actions"
                  className="grid grid-cols-4 gap-1 border-t border-line pt-3.5"
                >
                  {coreActions.map(({ to, label, icon: Icon, locked }) => (
                    <motion.div
                      key={to}
                      whileHover={{ y: -1.5 }}
                      whileTap={{ scale: 0.95 }}
                      transition={FG_SPRING}
                    >
                      <Link
                        to={to}
                        className={`group flex min-h-14 flex-col items-center justify-center gap-1.5 rounded-xl px-1 py-2 text-center transition-colors hover:bg-[var(--hover-wash)] ${
                          locked ? 'opacity-55' : ''
                        }`}
                      >
                        <span className="relative inline-flex items-center justify-center text-accent transition-transform duration-150 group-hover:scale-105">
                          <Icon size={19} strokeWidth={1.85} />
                          {locked && (
                            <Lock
                              size={10}
                              aria-label="Wallet Frozen"
                              className="absolute -top-1.5 -right-2 text-danger"
                            />
                          )}
                        </span>
                        <span className="text-[11px] leading-none font-medium tracking-tight text-muted transition-colors group-hover:text-ink">
                          {label}
                        </span>
                      </Link>
                    </motion.div>
                  ))}
                </div>
              </div>
            </SpotlightCard>
          </MotionItem>

          {/* First-Time New Wallet Onboarding Checklist (0 VND · ADR-013) */}
          <AnimatePresence>
            {rawBalanceBigInt === 0n && !onboardingDismissed && (
              <MotionItem>
                <section
                  aria-label="Get started checklist"
                  className="fg-card flex flex-col gap-3.5 p-5"
                >
                  <div className="flex items-start justify-between gap-3">
                    <div>
                      <h2 className="m-0 text-[15px] font-semibold text-ink">
                        <ShinyText
                          text="Get Started with FinGuard"
                          trigger="view"
                          color={theme === 'dark' ? '#f7f6f2' : '#161513'}
                          shineColor={theme === 'dark' ? '#dfb45f' : '#8f6414'}
                          speed={2}
                          shineWidth={26}
                          glow={0}
                        />
                      </h2>
                      <p className="mt-0.5 mb-0 text-xs text-muted">
                        Your VND wallet is active. Start with these core actions.
                      </p>
                    </div>
                    <button
                      type="button"
                      onClick={dismissOnboarding}
                      className="inline-flex min-h-9 items-center rounded-lg px-2.5 text-xs font-medium text-muted transition hover:bg-[var(--hover-wash)] hover:text-ink"
                    >
                      Dismiss
                    </button>
                  </div>
                  <div className="grid grid-cols-1 gap-2.5 sm:grid-cols-2">
                    <GlareHover
                      width="100%"
                      height="auto"
                      background="var(--bg)"
                      borderColor="var(--line)"
                      borderRadius="12px"
                      glareColor={theme === 'dark' ? '#dfb45f' : '#c99738'}
                      glareOpacity={theme === 'dark' ? 0.14 : 0.16}
                      variant="sheen"
                      rimGlint
                      transitionDuration={650}
                    >
                      <Link
                        to="/qr/receive"
                        className="flex w-full items-center gap-3 px-3.5 py-3 text-left"
                      >
                        <span className="tabular-mono inline-grid h-8 w-8 shrink-0 place-items-center rounded-full border border-accent-line bg-accent-soft text-xs font-semibold text-accent">
                          1
                        </span>
                        <div className="min-w-0">
                          <div className="text-xs font-semibold text-ink">Share your Receive QR</div>
                          <div className="text-[11px] text-muted">
                            Download PNG or copy a web payment link
                          </div>
                        </div>
                      </Link>
                    </GlareHover>
                    <GlareHover
                      width="100%"
                      height="auto"
                      background="var(--bg)"
                      borderColor="var(--line)"
                      borderRadius="12px"
                      glareColor={theme === 'dark' ? '#dfb45f' : '#c99738'}
                      glareOpacity={theme === 'dark' ? 0.14 : 0.16}
                      variant="sheen"
                      rimGlint
                      transitionDuration={650}
                    >
                      <Link
                        to="/me"
                        className="flex w-full items-center gap-3 px-3.5 py-3 text-left"
                      >
                        <span className="tabular-mono inline-grid h-8 w-8 shrink-0 place-items-center rounded-full border border-accent-line bg-accent-soft text-xs font-semibold text-accent">
                          2
                        </span>
                        <div className="min-w-0">
                          <div className="text-xs font-semibold text-ink">Review Security Center</div>
                          <div className="text-[11px] text-muted">
                            Check your daily limits, security settings & theme
                          </div>
                        </div>
                      </Link>
                    </GlareHover>
                  </div>
                </section>
              </MotionItem>
            )}
          </AnimatePresence>

          {/* Zone 5 · Recent Activity Feed */}
          <MotionItem>
            <section aria-label="Recent transactions" className="fg-card flex flex-col gap-4 p-5 sm:p-6">
              <div className="flex items-center justify-between gap-2">
                <h2 className="m-0 text-[15px] font-semibold text-ink">Recent Transactions</h2>
                <Link
                  to="/activity"
                  className="inline-flex items-center gap-1 text-xs font-semibold text-accent transition-opacity hover:opacity-80"
                >
                  <span>View All</span>
                  <ArrowRight size={13} />
                </Link>
              </div>

              {recentTxs.length === 0 ? (
                <div className="flex flex-col items-center gap-3 rounded-xl border border-dashed border-line-strong bg-bg px-5 py-8 text-center">
                  <Activity size={24} className="text-muted" aria-hidden="true" />
                  <div className="max-w-[38ch]">
                    <p className="m-0 text-sm font-semibold text-ink">No transactions yet</p>
                    <p className="mt-1 mb-0 text-xs leading-relaxed text-muted">
                      Your transfers and top-ups will appear here as soon as you make your first
                      transaction.
                    </p>
                  </div>
                </div>
              ) : (
                <ul className="m-0 flex list-none flex-col divide-y divide-line p-0">
                  {recentTxs.map((tx) => {
                    const isCredit = tx.direction === 'CREDIT';
                    const title = tx.counterparty
                      ? `${isCredit ? 'From' : 'To'} ${tx.counterparty.fullName}`
                      : tx.type === 'TOP_UP'
                        ? 'SePay Top-Up'
                        : tx.type.replace('_', ' ');
                    return (
                      <li
                        key={tx.id}
                        className="flex items-center justify-between gap-3 py-3 first:pt-1 last:pb-1"
                      >
                        <div className="flex min-w-0 items-center gap-3">
                          <span
                            className={`inline-grid h-9 w-9 shrink-0 place-items-center rounded-xl border ${
                              isCredit
                                ? 'border-success-line bg-success-soft text-success'
                                : 'border-line bg-surface-2 text-ink'
                            }`}
                          >
                            {isCredit ? <ArrowDownLeft size={16} /> : <ArrowUpRight size={16} />}
                          </span>
                          <div className="min-w-0">
                            <div className="truncate text-xs font-semibold text-ink">{title}</div>
                            <div className="truncate text-[11px] text-muted">
                              {tx.description || new Date(tx.createdAt).toLocaleString()}
                            </div>
                          </div>
                        </div>
                        <div className="text-right">
                          <div
                            className={`tabular-mono text-xs font-semibold ${
                              isCredit ? 'text-success' : 'text-ink'
                            }`}
                          >
                            {hideBalance
                              ? '••••'
                              : `${isCredit ? '+' : '-'}${formatVnd(tx.amount)}`}
                          </div>
                          <div className="tabular-mono text-[10px] text-muted-subtle">
                            {new Date(tx.createdAt).toLocaleDateString()}
                          </div>
                        </div>
                      </li>
                    );
                  })}
                </ul>
              )}
            </section>
          </MotionItem>
        </div>

        {/* Zone 4 · MoMo Financial Center & Quick Send Right Column */}
        <aside className="flex min-w-0 flex-col gap-5" aria-label="Financial center and quick send">
          {/* Financial Center / Cashflow & Daily Cap */}
          <MotionItem>
            <section className="fg-card flex flex-col gap-4 p-5">
              <div className="flex items-center justify-between gap-2">
                <h2 className="m-0 text-[15px] font-semibold text-ink">Financial Summary</h2>
                <span className="tabular-mono rounded-full border border-accent-line bg-accent-soft px-2.5 py-0.5 text-[10px] font-medium text-accent uppercase">
                  {user.role}
                </span>
              </div>

              <div className="grid grid-cols-2 gap-2.5">
                <div className="rounded-xl border border-line bg-bg p-3">
                  <div className="flex items-center gap-1.5 text-[11px] text-muted">
                    <ArrowDownLeft size={13} className="text-success" />
                    <span>Money In</span>
                  </div>
                  <div className="tabular-mono mt-1 text-sm font-semibold text-ink">
                    {hideBalance ? '••••' : formatVnd(moneyIn)}
                  </div>
                </div>
                <div className="rounded-xl border border-line bg-bg p-3">
                  <div className="flex items-center gap-1.5 text-[11px] text-muted">
                    <ArrowUpRight size={13} className="text-muted" />
                    <span>Money Out</span>
                  </div>
                  <div className="tabular-mono mt-1 text-sm font-semibold text-ink">
                    {hideBalance ? '••••' : formatVnd(moneyOut)}
                  </div>
                </div>
              </div>

              {(() => {
                const dailyLimit = BigInt(
                  limits?.transferDailyLimit ?? DEFAULT_VND_LIMITS.transferDailyLimit,
                );
                const dailyUsed = BigInt(limits?.transferDailyUsed ?? '0');
                const usedPct =
                  dailyLimit > 0n
                    ? Math.min(100, Number((dailyUsed * 100n) / dailyLimit))
                    : 0;
                return (
                  <div className="rounded-xl border border-line bg-bg p-3.5">
                    <div className="flex items-center justify-between text-xs">
                      <span className="text-muted">Daily Transfer Limit</span>
                      <span className="tabular-mono font-medium text-ink">{usedPct}% used</span>
                    </div>
                    <div className="mt-2 h-1.5 w-full overflow-hidden rounded-full bg-surface-2">
                      <div
                        className="h-full rounded-full bg-accent transition-all"
                        style={{ width: `${usedPct}%` }}
                      />
                    </div>
                    <div className="tabular-mono mt-1.5 flex items-center justify-between text-[11px] text-muted-subtle">
                      <span>{formatVnd(dailyUsed)}</span>
                      <span>{formatVnd(dailyLimit)}</span>
                    </div>
                  </div>
                );
              })()}

              <div className="flex items-center justify-between gap-2 border-t border-line pt-3 text-xs">
                <span className="text-muted">Wallet ID</span>
                <button
                  type="button"
                  onClick={handleCopyWalletId}
                  className="tabular-mono inline-flex items-center gap-1.5 font-medium text-ink transition-colors hover:text-accent"
                >
                  <span>{wallet?.id ? `${wallet.id.slice(0, 12)}…` : '—'}</span>
                  <Copy size={13} />
                </button>
              </div>
            </section>
          </MotionItem>

          {/* Quick Send Recent Contacts Strip */}
          <MotionItem>
            <section className="fg-card flex flex-col gap-3.5 p-5">
              <div className="flex items-center gap-2">
                <Users size={15} className="text-accent" />
                <h2 className="m-0 text-[15px] font-semibold text-ink">Quick Send</h2>
              </div>

              {quickContacts.length === 0 ? (
                <div className="rounded-xl border border-dashed border-line bg-bg px-3.5 py-4 text-xs leading-relaxed text-muted">
                  People you send money to will appear here for one-tap repeat transfers.
                </div>
              ) : (
                <div className="grid grid-cols-2 gap-2">
                  {quickContacts.map((contact) => (
                    <Link
                      key={contact.walletId}
                      to={`/transfer?walletId=${encodeURIComponent(contact.walletId)}`}
                      className="flex items-center gap-2 rounded-xl border border-line bg-bg p-2.5 text-left transition-colors hover:border-accent-line hover:bg-surface-2"
                    >
                      <span className="tabular-mono inline-grid h-8 w-8 shrink-0 place-items-center rounded-lg border border-accent-line bg-accent-soft text-[11px] font-semibold text-accent">
                        {getInitials(contact.fullName)}
                      </span>
                      <div className="min-w-0">
                        <div className="truncate text-xs font-semibold text-ink">
                          {contact.fullName}
                        </div>
                        <div className="truncate text-[10px] text-muted">{contact.email}</div>
                      </div>
                    </Link>
                  ))}
                </div>
              )}
            </section>
          </MotionItem>
        </aside>
      </div>
    </MotionPage>
  );
}
