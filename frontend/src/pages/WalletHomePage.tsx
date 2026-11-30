import {
  Activity,
  Copy,
  Eye,
  EyeOff,
  Lock,
  PlusCircle,
  QrCode,
  RefreshCw,
  ScanLine,
  Send,
  ShieldCheck,
} from 'lucide-react';
import { AnimatePresence, motion } from 'motion/react';
import { useState } from 'react';
import { Link } from 'react-router-dom';
import { ThemeToggleButton } from '../components/AppShell';
import { FG_EASE, FG_SPRING, MotionItem, MotionPage } from '../components/MotionPrimitives';
import CountUp from '../components/react-bits/CountUp';
import GlareHover from '../components/react-bits/GlareHover';
import Magnet from '../components/react-bits/Magnet';
import ShinyText from '../components/react-bits/ShinyText';
import SpotlightCard from '../components/react-bits/SpotlightCard';
import { apiClient } from '../lib/api-client';
import { DEFAULT_VND_LIMITS, formatVnd, formatVndNumber } from '../lib/format';
import { useAuthStore } from '../store/auth.store';
import { useUiStore } from '../store/ui.store';
import type { AuthUser } from '../types';

export function WalletHomePage() {
  const user = useAuthStore((s) => s.user);
  const setUser = useAuthStore((s) => s.setUser);
  const hideBalance = useUiStore((s) => s.hideBalance);
  const toggleHideBalance = useUiStore((s) => s.toggleHideBalance);
  const theme = useUiStore((s) => s.theme);
  const showToast = useUiStore((s) => s.showToast);

  const [syncing, setSyncing] = useState(false);
  const [onboardingDismissed, setOnboardingDismissed] = useState(() =>
    typeof window !== 'undefined'
      ? window.localStorage.getItem('finguard-onboarding-dismissed') === 'true'
      : false,
  );

  const dismissOnboarding = () => {
    window.localStorage.setItem('finguard-onboarding-dismissed', 'true');
    setOnboardingDismissed(true);
  };

  if (!user) return null;

  const wallet = user.wallet;
  const isFrozen = wallet?.status === 'FROZEN';
  const firstName = user.fullName.trim().split(/\s+/)[0] || user.fullName;
  const rawBalanceBigInt = (() => {
    try {
      return BigInt(wallet?.balance ?? '0');
    } catch {
      return 0n;
    }
  })();
  const canAnimateCount =
    rawBalanceBigInt >= 0n && rawBalanceBigInt <= BigInt(Number.MAX_SAFE_INTEGER);

  const handleSync = async () => {
    setSyncing(true);
    try {
      const { data } = await apiClient.get<{ user: AuthUser }>('/auth/me');
      setUser(data.user);
      showToast('Wallet balance synced');
    } catch {
      showToast('Unable to refresh wallet right now');
    } finally {
      setSyncing(false);
    }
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

  return (
    <MotionPage className="mx-auto w-full max-w-[1080px] px-4 py-6 md:px-7 md:py-8">
      {/* Greeting Header */}
      <MotionItem>
        <header className="mb-6 flex flex-wrap items-center justify-between gap-3">
          <div className="min-w-0">
            <h1 className="m-0 text-xl font-semibold tracking-[-0.025em] text-ink sm:text-2xl">
              Good day, {firstName}
            </h1>
            <p className="mt-0.5 truncate text-[13px] text-muted">{user.email}</p>
          </div>

          <div className="flex flex-wrap items-center gap-2">
            <div className="md:hidden">
              <ThemeToggleButton />
            </div>
            {wallet?.id && (
              <motion.button
                type="button"
                whileHover={{ y: -1 }}
                whileTap={{ scale: 0.96 }}
                transition={FG_SPRING}
                onClick={handleCopyWalletId}
                className="inline-flex min-h-11 items-center gap-1.5 rounded-xl border border-line bg-surface-2 px-3 text-xs font-semibold whitespace-nowrap text-ink transition-colors hover:border-line-strong hover:bg-surface-3 sm:min-h-9"
              >
                <Copy size={14} />
                <span className="hidden sm:inline">Copy Wallet ID</span>
                <span className="sm:hidden">Wallet ID</span>
              </motion.button>
            )}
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
              <span>{syncing ? 'Syncing…' : 'Sync'}</span>
            </motion.button>
          </div>
        </header>
      </MotionItem>

      {/* Asymmetric 2-Column Finance Workspace */}
      <div className="grid grid-cols-1 items-start gap-6 lg:grid-cols-[minmax(0,1.55fr)_minmax(290px,1fr)]">
        {/* Primary Column */}
        <div className="flex min-w-0 flex-col gap-5">
          {/* Balance Hero Card with React Bits SpotlightCard + CountUp */}
          <MotionItem>
            <SpotlightCard
              aria-label="Wallet balance"
              theme={theme}
              spotlightColor={theme === 'dark' ? '#dfb45f' : '#c99738'}
              intensity={theme === 'dark' ? 0.16 : 0.13}
              spotlightSize={320}
              borderGlow={0.55}
              smoothing={0.22}
              className="fg-balance-card rounded-2xl! p-6! sm:p-7!"
            >
              <div className="flex flex-col gap-5">
                <div className="flex items-center justify-between gap-3">
                  <div className="flex items-center gap-2">
                    <span className="text-[13px] font-medium text-muted">Available Balance</span>
                    <motion.button
                      type="button"
                      whileTap={{ scale: 0.9 }}
                      onClick={toggleHideBalance}
                      aria-pressed={hideBalance}
                      aria-label={hideBalance ? 'Show balance' : 'Hide balance'}
                      className="inline-grid h-11 w-11 place-items-center rounded-lg text-muted transition-colors hover:bg-[var(--hover-wash)] hover:text-ink sm:h-9 sm:w-9"
                    >
                      {hideBalance ? <EyeOff size={16} /> : <Eye size={16} />}
                    </motion.button>
                  </div>

                  <span
                    className={`tabular-mono inline-flex items-center rounded-full border px-2.5 py-0.5 text-[11px] font-medium uppercase ${
                      isFrozen
                        ? 'border-danger-line bg-danger-soft text-danger'
                        : 'border-success-line bg-success-soft text-success'
                    }`}
                  >
                    {wallet?.status ?? 'ACTIVE'}
                  </span>
                </div>

                <div className="flex flex-wrap items-baseline gap-2.5">
                  <div className="tabular-mono text-[clamp(32px,4.2vw,46px)] leading-[1.08] font-semibold tracking-[-0.03em] text-ink">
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

                {/* Inline Wise/MoMo-Style Action Strip (Equal-Edge 2x2 Grid on Mobile, Flex Row on >=640px) */}
                <div
                  className="grid grid-cols-1 gap-2.5 pt-1 min-[360px]:grid-cols-2 sm:flex sm:flex-wrap"
                  aria-label="Quick actions"
                >
                  <Magnet
                    padding={22}
                    magnetStrength={5}
                    maxOffset={5}
                    tilt={0}
                    scale={1.015}
                    wrapperClassName="w-full sm:w-auto"
                    innerClassName="w-full sm:w-auto"
                  >
                    <Link
                      to="/qr/receive"
                      className="inline-flex min-h-11 w-full items-center justify-center gap-2 rounded-full bg-action px-4 text-sm font-semibold whitespace-nowrap text-action-ink transition-colors hover:bg-action-hover sm:w-auto sm:px-4.5"
                    >
                      <QrCode size={16} />
                      <span>My Receive QR</span>
                    </Link>
                  </Magnet>

                  <button
                    type="button"
                    disabled
                    title="Pending backend: POST /payments/top-up (src/payments)"
                    className="inline-flex min-h-11 w-full items-center justify-center gap-2 rounded-full border border-line bg-surface-2 px-3.5 text-sm font-semibold whitespace-nowrap text-muted opacity-60 sm:w-auto sm:px-4"
                  >
                    <PlusCircle size={16} />
                    <span>Add Money</span>
                    <span className="tabular-mono rounded border border-line px-1.5 py-0.5 text-[9px] uppercase">
                      BE
                    </span>
                  </button>

                  <button
                    type="button"
                    disabled
                    title="Pending backend: POST /transfers (src/transfers)"
                    className="inline-flex min-h-11 w-full items-center justify-center gap-2 rounded-full border border-line bg-surface-2 px-3.5 text-sm font-semibold whitespace-nowrap text-muted opacity-60 sm:w-auto sm:px-4"
                  >
                    <Send size={16} />
                    <span>Send</span>
                    <span className="tabular-mono rounded border border-line px-1.5 py-0.5 text-[9px] uppercase">
                      BE
                    </span>
                  </button>

                  <button
                    type="button"
                    disabled
                    title="Pending backend: GET /transfers/recipient-lookup (src/transfers)"
                    className="inline-flex min-h-11 w-full items-center justify-center gap-2 rounded-full border border-line bg-surface-2 px-3.5 text-sm font-semibold whitespace-nowrap text-muted opacity-60 sm:w-auto sm:px-4"
                  >
                    <ScanLine size={16} />
                    <span>Scan QR</span>
                    <span className="tabular-mono rounded border border-line px-1.5 py-0.5 text-[9px] uppercase">
                      BE
                    </span>
                  </button>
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
                  className="fg-card flex flex-col gap-3.5 p-5 sm:p-6"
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
                        Your VND wallet is active. Explore the ready flows below.
                      </p>
                    </div>
                    <button
                      type="button"
                      onClick={dismissOnboarding}
                      className="inline-flex min-h-11 items-center rounded-lg px-2.5 text-xs font-medium text-muted transition hover:bg-[var(--hover-wash)] hover:text-ink sm:min-h-9"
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
                        to="/security"
                        className="flex w-full items-center gap-3 px-3.5 py-3 text-left"
                      >
                        <span className="tabular-mono inline-grid h-8 w-8 shrink-0 place-items-center rounded-full border border-accent-line bg-accent-soft text-xs font-semibold text-accent">
                          2
                        </span>
                        <div className="min-w-0">
                          <div className="text-xs font-semibold text-ink">Review limits & theme</div>
                          <div className="text-[11px] text-muted">
                            Check VND caps and Dark/Light appearance
                          </div>
                        </div>
                      </Link>
                    </GlareHover>
                  </div>
                </section>
              </MotionItem>
            )}
          </AnimatePresence>

          {/* Recent Activity Placeholder */}
          <MotionItem>
            <section aria-label="Recent transactions" className="fg-card flex flex-col gap-4 p-6">
              <div className="flex items-center justify-between gap-2">
                <h2 className="m-0 text-[15px] font-semibold text-ink">Recent Transactions</h2>
                <span className="tabular-mono rounded-full border border-line bg-surface-2 px-2.5 py-0.5 text-[10px] font-medium text-muted uppercase">
                  Awaiting BE Ledger API
                </span>
              </div>

              <div className="flex flex-col items-center gap-3 rounded-xl border border-dashed border-line-strong bg-bg px-5 py-9 text-center">
                <span className="inline-grid h-10 w-10 place-items-center rounded-full border border-line bg-surface-2 text-muted">
                  <Activity size={18} />
                </span>
                <div className="max-w-[38ch]">
                  <p className="m-0 text-sm font-semibold text-ink">Ledger stream not connected yet</p>
                  <p className="mt-1 mb-0 text-xs leading-relaxed text-muted">
                    Your live VND balance is hydrated from <code className="tabular-mono">GET /auth/me</code>.
                    Immutable transaction rows will appear here automatically once{' '}
                    <code className="tabular-mono">GET /wallet/transactions</code> is implemented in{' '}
                    <code className="tabular-mono">src/wallet</code>.
                  </p>
                </div>
                <motion.div whileHover={{ y: -1 }} whileTap={{ scale: 0.97 }} transition={FG_SPRING}>
                  <Link
                    to="/qr/receive"
                    className="mt-1 inline-flex min-h-9 items-center gap-1.5 rounded-xl border border-line bg-surface-2 px-3.5 text-xs font-semibold text-ink transition-colors hover:border-line-strong hover:bg-surface-3"
                  >
                    <QrCode size={14} />
                    <span>Open My Receive QR</span>
                  </Link>
                </motion.div>
              </div>
            </section>
          </MotionItem>
        </div>

        {/* Contextual Right Column */}
        <aside className="flex min-w-0 flex-col gap-5" aria-label="Wallet details and security">
          <MotionItem>
            <section className="fg-card flex flex-col gap-4 p-6">
              <div className="flex items-center justify-between gap-2">
                <h2 className="m-0 text-[15px] font-semibold text-ink">Wallet Identity</h2>
                <span className="tabular-mono rounded-full border border-accent-line bg-accent-soft px-2.5 py-0.5 text-[10px] font-medium text-accent uppercase">
                  {user.role}
                </span>
              </div>

              <div className="overflow-hidden rounded-xl border border-line bg-bg text-[13px]">
                <div className="flex items-center justify-between gap-3 border-b border-line px-3.5 py-3">
                  <span className="text-muted">Currency</span>
                  <span className="tabular-mono font-medium text-ink">
                    {wallet?.currency ?? 'VND'}
                  </span>
                </div>
                <div className="flex items-center justify-between gap-3 border-b border-line px-3.5 py-3">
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
                <div className="flex items-center justify-between gap-3 px-3.5 py-3">
                  <span className="text-muted">P2P Daily Cap</span>
                  <span className="tabular-mono font-medium text-ink">
                    {formatVnd(DEFAULT_VND_LIMITS.transferDailyLimit)}
                  </span>
                </div>
              </div>
            </section>
          </MotionItem>

          <MotionItem>
            <section className="fg-card flex items-start justify-between gap-3 p-6">
              <div className="flex items-start gap-3">
                <span className="mt-0.5 inline-grid h-9 w-9 shrink-0 place-items-center rounded-xl border border-accent-line bg-accent-soft text-accent">
                  <ShieldCheck size={17} />
                </span>
                <div>
                  <div className="text-sm font-semibold text-ink">Security & Limits</div>
                  <p className="mt-1 mb-0 text-xs leading-relaxed text-muted">
                    Inspect configured VND transfer bounds, switch Light/Dark appearance, or sign out.
                  </p>
                </div>
              </div>
              <motion.div whileHover={{ y: -1 }} whileTap={{ scale: 0.96 }} transition={FG_SPRING}>
                <Link
                  to="/security"
                  className="inline-flex min-h-9 shrink-0 items-center gap-1 rounded-xl border border-line bg-surface-2 px-3 text-xs font-semibold text-ink transition-colors hover:border-line-strong hover:bg-surface-3"
                >
                  <Lock size={13} />
                  <span>Open</span>
                </Link>
              </motion.div>
            </section>
          </MotionItem>
        </aside>
      </div>
    </MotionPage>
  );
}
