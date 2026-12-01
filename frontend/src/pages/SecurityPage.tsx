import {
  Check,
  CheckCircle2,
  Clock,
  Copy,
  Eye,
  EyeOff,
  KeyRound,
  Lock,
  LogOut,
  Moon,
  QrCode,
  ShieldCheck,
  Sun,
  Wallet,
} from 'lucide-react';
import { motion } from 'motion/react';
import { FormEvent, useEffect, useState } from 'react';
import { Link, useNavigate } from 'react-router-dom';
import { FG_SPRING, MotionItem, MotionPage } from '../components/MotionPrimitives';
import SpotlightCard from '../components/react-bits/SpotlightCard';
import {
  changeAccountPassword,
  extractApiErrorMessage,
  fetchWalletSummary,
} from '../lib/finguard-api';
import {
  DEFAULT_VND_LIMITS,
  formatVnd,
  getInitials,
  getJwtSecondsRemaining,
} from '../lib/format';
import { useAuthStore } from '../store/auth.store';
import { useUiStore } from '../store/ui.store';
import type { WalletLimits } from '../types';

export function SecurityPage() {
  const user = useAuthStore((s) => s.user);
  const accessToken = useAuthStore((s) => s.accessToken);
  const isStubSession = useAuthStore((s) => s.isStubSession);
  const setSession = useAuthStore((s) => s.setSession);
  const setUser = useAuthStore((s) => s.setUser);
  const clearSession = useAuthStore((s) => s.clearSession);
  const theme = useUiStore((s) => s.theme);
  const setTheme = useUiStore((s) => s.setTheme);
  const hideBalance = useUiStore((s) => s.hideBalance);
  const toggleHideBalance = useUiStore((s) => s.toggleHideBalance);
  const showToast = useUiStore((s) => s.showToast);
  const navigate = useNavigate();

  const [copiedId, setCopiedId] = useState(false);
  const [limits, setLimits] = useState<WalletLimits | null>(null);
  const [showPasswordForm, setShowPasswordForm] = useState(false);
  const [currentPassword, setCurrentPassword] = useState('');
  const [newPassword, setNewPassword] = useState('');
  const [passwordError, setPasswordError] = useState('');
  const [savingPassword, setSavingPassword] = useState(false);
  const [secondsLeft, setSecondsLeft] = useState<number | null>(() =>
    getJwtSecondsRemaining(accessToken),
  );

  useEffect(() => {
    const tick = () => setSecondsLeft(getJwtSecondsRemaining(accessToken));
    tick();
    const timer = window.setInterval(tick, 15_000);
    return () => window.clearInterval(timer);
  }, [accessToken]);

  useEffect(() => {
    if (isStubSession) return;
    fetchWalletSummary()
      .then((summary) => {
        setLimits(summary.limits);
        const currentUser = useAuthStore.getState().user;
        if (currentUser) {
          setUser({ ...currentUser, wallet: summary.wallet });
        }
      })
      .catch(() => undefined);
  }, [isStubSession, setUser]);

  if (!user) return null;

  const wallet = user.wallet;
  const isFrozen = wallet?.status === 'FROZEN';
  const initials = getInitials(user.fullName);

  const sessionLabel =
    secondsLeft !== null && secondsLeft > 0
      ? `${Math.floor(secondsLeft / 60)}m ${secondsLeft % 60}s left`
      : 'Active';

  const handleCopyWalletId = async () => {
    if (!wallet?.id) return;
    try {
      await navigator.clipboard.writeText(wallet.id);
      setCopiedId(true);
      showToast('Wallet ID copied');
      setTimeout(() => setCopiedId(false), 1800);
    } catch {
      showToast('Copy unavailable');
    }
  };

  const handleSignOut = () => {
    clearSession(false);
    showToast('Signed out of FinGuard');
    navigate('/auth', { replace: true });
  };

  const handlePasswordSubmit = async (e: FormEvent) => {
    e.preventDefault();
    if (savingPassword) return;
    if (isStubSession) {
      showToast('Sign in with a real account to change your password');
      return;
    }

    setSavingPassword(true);
    setPasswordError('');
    try {
      const res = await changeAccountPassword({ currentPassword, newPassword });
      setSession(res.accessToken, user);
      setCurrentPassword('');
      setNewPassword('');
      setShowPasswordForm(false);
      showToast('Password updated successfully');
    } catch (err) {
      setPasswordError(extractApiErrorMessage(err, 'Failed to update password'));
    } finally {
      setSavingPassword(false);
    }
  };

  return (
    <MotionPage className="mx-auto w-full max-w-[760px] px-4 py-6 md:px-7 md:py-8">
      <MotionItem>
        <header className="mb-5">
          <h1 className="m-0 text-2xl font-semibold tracking-[-0.025em] text-ink">
            Me & My Wallet
          </h1>
          <p className="mt-1 mb-0 text-[13px] text-muted">
            Your profile, wallet limits, security settings, and preferences.
          </p>
        </header>
      </MotionItem>

      <div className="flex flex-col gap-5">
        {/* Block 1 · MoMo-Style Profile Identity Hero Card with 1-Tap My QR */}
        <MotionItem>
          <SpotlightCard
            theme={theme}
            spotlightColor={theme === 'dark' ? '#dfb45f' : '#c99738'}
            intensity={theme === 'dark' ? 0.13 : 0.11}
            spotlightSize={300}
            borderGlow={0.45}
            smoothing={0.22}
            className="fg-balance-card rounded-2xl! p-5! sm:p-6!"
          >
            <div className="flex flex-col gap-4">
              <div className="flex flex-wrap items-center justify-between gap-4">
                <div className="flex min-w-0 items-center gap-3.5">
                  <span className="tabular-mono inline-grid h-13 w-13 shrink-0 place-items-center rounded-2xl border border-accent-line bg-accent-soft text-base font-semibold text-accent">
                    {initials}
                  </span>
                  <div className="min-w-0">
                    <div className="flex flex-wrap items-center gap-2">
                      <h2 className="m-0 truncate text-lg font-semibold text-ink">
                        {user.fullName}
                      </h2>
                      <span className="tabular-mono rounded-full border border-accent-line bg-accent-soft px-2 py-0.5 text-[10px] font-medium text-accent uppercase">
                        {user.role}
                      </span>
                      <span
                        className={`tabular-mono rounded-full border px-2 py-0.5 text-[10px] font-medium uppercase ${
                          isFrozen
                            ? 'border-danger-line bg-danger-soft text-danger'
                            : 'border-success-line bg-success-soft text-success'
                        }`}
                      >
                        {wallet?.status ?? 'ACTIVE'}
                      </span>
                    </div>
                    <p className="tabular-mono mt-0.5 mb-0 truncate text-xs text-muted">
                      {user.email}
                    </p>
                  </div>
                </div>

                <motion.div whileHover={{ y: -1 }} whileTap={{ scale: 0.97 }} transition={FG_SPRING}>
                  <Link
                    to="/qr/receive"
                    className="inline-flex min-h-11 items-center gap-2 rounded-xl bg-action px-4 text-xs font-semibold whitespace-nowrap text-action-ink transition-colors hover:bg-action-hover sm:min-h-10"
                  >
                    <QrCode size={15} />
                    <span>My Receive QR</span>
                  </Link>
                </motion.div>
              </div>

              <div className="flex flex-wrap items-center justify-between gap-2 border-t border-line pt-3.5 text-xs">
                <span className="text-muted">Wallet ID</span>
                <button
                  type="button"
                  onClick={handleCopyWalletId}
                  className="tabular-mono inline-flex items-center gap-1.5 font-medium text-ink transition-colors hover:text-accent"
                >
                  <span className="break-all">{wallet?.id ?? '—'}</span>
                  {copiedId ? (
                    <Check size={14} className="shrink-0 text-success" />
                  ) : (
                    <Copy size={14} className="shrink-0" />
                  )}
                </button>
              </div>
            </div>
          </SpotlightCard>
        </MotionItem>

        {/* Block 2 · My Wallet & VND Limits Summary Card */}
        <MotionItem>
          <section className="fg-card flex flex-col gap-4 p-5 sm:p-6">
            <div className="flex flex-wrap items-center justify-between gap-2">
              <div className="flex items-center gap-2">
                <Wallet size={16} className="text-accent" />
                <h2 className="m-0 text-[15px] font-semibold text-ink">My Wallet & VND Limits</h2>
              </div>
              <span className="tabular-mono rounded-full border border-line bg-surface-2 px-2.5 py-0.5 text-[10px] font-medium text-muted uppercase">
                Standard Limits
              </span>
            </div>

            <div className="flex flex-wrap items-baseline justify-between gap-2 rounded-xl border border-line bg-bg px-4 py-3.5">
              <div>
                <div className="text-[11px] font-medium text-muted">Available Balance</div>
                <div className="tabular-mono mt-0.5 text-xl font-semibold text-ink">
                  {hideBalance ? '•••••• VND' : formatVnd(wallet?.balance)}
                </div>
              </div>
              <div className="text-right">
                <div className="text-[11px] text-muted">Funding Channel</div>
                <div className="text-xs font-semibold text-ink">SePay VietQR / VA</div>
              </div>
            </div>

            <div className="overflow-hidden rounded-xl border border-line bg-bg text-[13px]">
              <div className="flex flex-col items-start gap-1 border-b border-line px-3.5 py-3 sm:flex-row sm:items-center sm:justify-between sm:gap-3">
                <span className="text-muted">SePay Top-Up Bounds</span>
                <span className="tabular-mono font-medium text-ink">
                  {formatVnd(limits?.topUpMin ?? DEFAULT_VND_LIMITS.topUpMin)} –{' '}
                  {formatVnd(limits?.topUpMax ?? DEFAULT_VND_LIMITS.topUpMax)}
                </span>
              </div>
              <div className="flex flex-col items-start gap-1 border-b border-line px-3.5 py-3 sm:flex-row sm:items-center sm:justify-between sm:gap-3">
                <span className="text-muted">P2P Per-Transfer Limit</span>
                <span className="tabular-mono font-medium text-ink">
                  {formatVnd(limits?.transferMin ?? DEFAULT_VND_LIMITS.transferMin)} –{' '}
                  {formatVnd(limits?.transferMaxPerTx ?? DEFAULT_VND_LIMITS.transferMaxPerTx)}
                </span>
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
                  <div className="flex flex-col gap-2 px-3.5 py-3">
                    <div className="flex items-center justify-between gap-2">
                      <span className="text-muted">Daily Outgoing Cap (UTC+7)</span>
                      <span className="tabular-mono font-medium text-ink">
                        {formatVnd(dailyUsed)} / {formatVnd(dailyLimit)}
                      </span>
                    </div>
                    <div className="h-1.5 w-full overflow-hidden rounded-full bg-surface-2">
                      <div
                        className="h-full rounded-full bg-accent transition-all"
                        style={{ width: `${usedPct}%` }}
                      />
                    </div>
                  </div>
                );
              })()}
            </div>
          </section>
        </MotionItem>

        {/* Block 3 · MoMo-Style Security Center (Trung tâm Bảo mật) */}
        <MotionItem>
          <section className="fg-card flex flex-col gap-4 p-5 sm:p-6">
            <div className="flex items-center justify-between gap-2">
              <div className="flex items-center gap-2">
                <ShieldCheck size={17} className="text-accent" />
                <h2 className="m-0 text-[15px] font-semibold text-ink">Security Center</h2>
              </div>
              <span className="tabular-mono rounded-full border border-success-line bg-success-soft px-2.5 py-0.5 text-[10px] font-medium text-success uppercase">
                Active Guard
              </span>
            </div>

            <div className="overflow-hidden rounded-xl border border-line bg-bg divide-y divide-line">
              {/* Live Row 1: Password Protection */}
              <div className="flex flex-wrap items-center justify-between gap-3 px-4 py-3.5">
                <div className="flex items-start gap-3">
                  <CheckCircle2 size={16} className="mt-0.5 shrink-0 text-success" />
                  <div>
                    <div className="text-xs font-semibold text-ink">Password Protection</div>
                    <div className="mt-0.5 text-[11px] text-muted">
                      Your password is encrypted and verified whenever you sign in.
                    </div>
                  </div>
                </div>
                <span className="tabular-mono rounded-full border border-success-line bg-success-soft px-2.5 py-0.5 text-[10px] font-medium text-success uppercase">
                  Protected
                </span>
              </div>

              {/* Live Row 2: Active Session Countdown */}
              <div className="flex flex-wrap items-center justify-between gap-3 px-4 py-3.5">
                <div className="flex items-start gap-3">
                  <Clock size={16} className="mt-0.5 shrink-0 text-accent" />
                  <div>
                    <div className="text-xs font-semibold text-ink">Active Session</div>
                    <div className="mt-0.5 text-[11px] text-muted">
                      Alerts you 5 minutes before automatic sign-out for your safety.
                    </div>
                  </div>
                </div>
                <span className="tabular-mono rounded-full border border-accent-line bg-accent-soft px-2.5 py-0.5 text-[10px] font-medium text-accent">
                  {sessionLabel}
                </span>
              </div>

              {/* Coming Soon Row 3: Optional 6-Digit Transaction PIN */}
              <div className="flex flex-wrap items-center justify-between gap-3 px-4 py-3.5">
                <div className="flex items-start gap-3">
                  <Lock size={16} className="mt-0.5 shrink-0 text-muted" />
                  <div>
                    <div className="text-xs font-semibold text-ink">6-Digit Transfer PIN</div>
                    <div className="mt-0.5 text-[11px] text-muted">
                      Add an extra 6-digit PIN check before sending money.
                    </div>
                  </div>
                </div>
                <span className="tabular-mono rounded-full border border-line bg-surface-2 px-2.5 py-0.5 text-[10px] font-medium text-muted uppercase">
                  Coming soon
                </span>
              </div>

              {/* Live Row 4: Account Password Change */}
              <div className="px-4 py-3.5">
                <div className="flex flex-wrap items-center justify-between gap-3">
                  <div className="flex items-start gap-3">
                    <KeyRound size={16} className="mt-0.5 shrink-0 text-accent" />
                    <div>
                      <div className="text-xs font-semibold text-ink">Change Password</div>
                      <div className="mt-0.5 text-[11px] text-muted">
                        Update your account password anytime.
                      </div>
                    </div>
                  </div>
                  <button
                    type="button"
                    onClick={() => {
                      setPasswordError('');
                      setShowPasswordForm((prev) => !prev);
                    }}
                    className="rounded-lg border border-line bg-surface-2 px-3 py-1.5 text-xs font-semibold text-ink hover:bg-surface-3"
                  >
                    {showPasswordForm ? 'Close' : 'Update'}
                  </button>
                </div>

                {showPasswordForm && (
                  <form onSubmit={handlePasswordSubmit} className="mt-3 flex flex-col gap-2.5 border-t border-line pt-3">
                    <input
                      type="password"
                      required
                      placeholder="Current password"
                      value={currentPassword}
                      onChange={(e) => setCurrentPassword(e.target.value)}
                      className="w-full rounded-xl border border-line bg-surface px-3 py-2 text-xs text-ink focus:border-accent focus:outline-none"
                    />
                    <input
                      type="password"
                      required
                      minLength={8}
                      placeholder="New password (8+ chars, upper/lower/number/special)"
                      value={newPassword}
                      onChange={(e) => setNewPassword(e.target.value)}
                      className="w-full rounded-xl border border-line bg-surface px-3 py-2 text-xs text-ink focus:border-accent focus:outline-none"
                    />
                    {passwordError && (
                      <p role="alert" className="m-0 text-xs font-medium text-danger">
                        {passwordError}
                      </p>
                    )}
                    <button
                      type="submit"
                      disabled={savingPassword}
                      className="inline-flex min-h-9 items-center justify-center rounded-xl bg-action px-4 text-xs font-semibold text-action-ink hover:bg-action-hover disabled:opacity-50"
                    >
                      {savingPassword ? 'Updating...' : 'Save New Password'}
                    </button>
                  </form>
                )}
              </div>
            </div>
          </section>
        </MotionItem>

        {/* Block 4 · Preferences & Sign Out */}
        <MotionItem>
          <section className="fg-card flex flex-col gap-4 p-5 sm:p-6">
            <h2 className="m-0 text-[15px] font-semibold text-ink">Preferences & Session</h2>

            <div className="flex flex-wrap items-center justify-between gap-4 border-b border-line pb-4">
              <div>
                <div className="text-xs font-semibold text-ink">Appearance</div>
                <p className="mt-0.5 mb-0 text-xs text-muted">
                  FinGuard Obsidian Dark (default) or Warm Alabaster Light.
                </p>
              </div>
              <div
                role="radiogroup"
                aria-label="Color theme"
                className="grid w-full grid-cols-2 gap-1 rounded-xl border border-line bg-surface-2 p-1 sm:w-auto"
              >
                {(['dark', 'light'] as const).map((mode) => {
                  const checked = theme === mode;
                  return (
                    <button
                      key={mode}
                      type="button"
                      role="radio"
                      aria-checked={checked}
                      onClick={() => setTheme(mode)}
                      className={`relative inline-flex min-h-10 items-center justify-center gap-1.5 rounded-lg px-3.5 text-xs font-semibold whitespace-nowrap transition-colors sm:min-h-9 ${
                        checked ? 'text-ink' : 'text-muted hover:text-ink'
                      }`}
                    >
                      {checked && (
                        <motion.span
                          layoutId="security-theme-pill"
                          transition={FG_SPRING}
                          className="pointer-events-none absolute inset-0 rounded-lg border border-line bg-surface shadow-xs"
                        />
                      )}
                      <span className="relative z-10 inline-flex items-center gap-1.5">
                        {mode === 'dark' ? <Moon size={14} /> : <Sun size={14} />}
                        <span>{mode === 'dark' ? 'Dark' : 'Light'}</span>
                      </span>
                    </button>
                  );
                })}
              </div>
            </div>

            <div className="flex flex-wrap items-center justify-between gap-4 border-b border-line pb-4">
              <div>
                <div className="text-xs font-semibold text-ink">Balance Privacy</div>
                <p className="mt-0.5 mb-0 text-xs text-muted">
                  Mask VND amounts across Home, Activity, and sidebar readout.
                </p>
              </div>
              <button
                type="button"
                role="switch"
                aria-checked={hideBalance}
                onClick={toggleHideBalance}
                className="inline-flex min-h-10 items-center gap-2 rounded-xl border border-line bg-surface-2 px-3.5 text-xs font-semibold text-ink transition-colors hover:border-line-strong hover:bg-surface-3 sm:min-h-9"
              >
                {hideBalance ? <EyeOff size={14} className="text-accent" /> : <Eye size={14} />}
                <span>{hideBalance ? 'Balance Hidden' : 'Balance Visible'}</span>
              </button>
            </div>

            <div className="flex flex-wrap items-center justify-between gap-4 pt-1">
              <p className="m-0 text-xs text-muted">
                Signing out ends your current session and returns you to Sign In.
              </p>
              <motion.button
                type="button"
                whileHover={{ y: -1 }}
                whileTap={{ scale: 0.97 }}
                transition={FG_SPRING}
                onClick={handleSignOut}
                className="inline-flex min-h-11 w-full items-center justify-center gap-2 rounded-xl border border-danger-line bg-danger-soft px-4 text-sm font-semibold whitespace-nowrap text-danger transition-colors hover:border-danger sm:w-auto"
              >
                <LogOut size={16} />
                <span>Sign Out</span>
              </motion.button>
            </div>
          </section>
        </MotionItem>
      </div>
    </MotionPage>
  );
}
