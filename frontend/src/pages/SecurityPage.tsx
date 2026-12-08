import {
  AlertCircle,
  Check,
  CheckCircle2,
  ChevronRight,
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
  X,
} from 'lucide-react';
import { AnimatePresence, motion } from 'motion/react';
import { FormEvent, useEffect, useState } from 'react';
import { Link, useNavigate } from 'react-router-dom';
import { FG_EASE, FG_SPRING, MotionItem, MotionPage } from '../components/MotionPrimitives';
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
  const [showPasswordModal, setShowPasswordModal] = useState(false);
  const [currentPassword, setCurrentPassword] = useState('');
  const [newPassword, setNewPassword] = useState('');
  const [confirmPassword, setConfirmPassword] = useState('');
  const [showCurrentPassword, setShowCurrentPassword] = useState(false);
  const [showNewPassword, setShowNewPassword] = useState(false);
  const [showConfirmPassword, setShowConfirmPassword] = useState(false);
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
    fetchWalletSummary()
      .then((summary) => {
        setLimits(summary.limits);
        const currentUser = useAuthStore.getState().user;
        if (currentUser) {
          setUser({ ...currentUser, wallet: summary.wallet });
        }
      })
      .catch(() => undefined);
  }, [setUser]);

  useEffect(() => {
    if (!showPasswordModal) return;
    const handleKeyDown = (e: KeyboardEvent) => {
      if (e.key === 'Escape' && !savingPassword) {
        setShowPasswordModal(false);
      }
    };
    window.addEventListener('keydown', handleKeyDown);
    return () => window.removeEventListener('keydown', handleKeyDown);
  }, [showPasswordModal, savingPassword]);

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

  const passwordChecks = [
    { label: '8+ characters', met: newPassword.length >= 8 && newPassword.length <= 72 },
    { label: 'Uppercase (A–Z)', met: /[A-Z]/.test(newPassword) },
    { label: 'Lowercase (a–z)', met: /[a-z]/.test(newPassword) },
    { label: 'Number (0–9)', met: /\d/.test(newPassword) },
    { label: 'Special (!@#$…)', met: /[^A-Za-z0-9]/.test(newPassword) },
  ];

  const openPasswordModal = () => {
    setCurrentPassword('');
    setNewPassword('');
    setConfirmPassword('');
    setShowCurrentPassword(false);
    setShowNewPassword(false);
    setShowConfirmPassword(false);
    setPasswordError('');
    setShowPasswordModal(true);
  };

  const closePasswordModal = () => {
    if (savingPassword) return;
    setShowPasswordModal(false);
    setPasswordError('');
  };

  const handlePasswordSubmit = async (e: FormEvent) => {
    e.preventDefault();
    if (savingPassword) return;

    if (!currentPassword) {
      setPasswordError('Please enter your current password.');
      return;
    }

    const missing = passwordChecks.filter((c) => !c.met).map((c) => c.label.toLowerCase());
    if (missing.length > 0) {
      setPasswordError(
        `Your new password is missing: ${missing.join(', ')}.`,
      );
      return;
    }

    if (newPassword === currentPassword) {
      setPasswordError('Your new password must be different from your current password.');
      return;
    }

    if (newPassword !== confirmPassword) {
      setPasswordError('The new passwords you entered do not match.');
      return;
    }

    setSavingPassword(true);
    setPasswordError('');
    try {
      await changeAccountPassword({ currentPassword, newPassword });
      setShowPasswordModal(false);
      setCurrentPassword('');
      setNewPassword('');
      setConfirmPassword('');
      clearSession(false);
      showToast('Password updated. Please sign in with your new password.');
      navigate('/auth?reason=password_changed', { replace: true });
    } catch (err) {
      const rawMessage = extractApiErrorMessage(err, 'Failed to update password');
      if (rawMessage.includes('newPassword')) {
        setPasswordError(
          'Your new password must be 8–72 characters and include an uppercase letter, lowercase letter, number, and special character.',
        );
      } else {
        setPasswordError(rawMessage);
      }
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

              {/* Live Row 4: Account Password Change (Facebook-style action row -> Modal) */}
              <button
                type="button"
                onClick={openPasswordModal}
                className="flex w-full items-center justify-between gap-3 px-4 py-3.5 text-left transition-colors hover:bg-[var(--hover-wash)]"
              >
                <div className="flex items-start gap-3">
                  <KeyRound size={16} className="mt-0.5 shrink-0 text-accent" />
                  <div>
                    <div className="text-xs font-semibold text-ink">Change Password</div>
                    <div className="mt-0.5 text-[11px] text-muted">
                      Update your account password anytime.
                    </div>
                  </div>
                </div>
                <ChevronRight size={16} className="shrink-0 text-muted" />
              </button>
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

      {/* Facebook-style Change Password Modal Dialog */}
      <AnimatePresence>
        {showPasswordModal && (
          <motion.div
            key="change-password-backdrop"
            initial={{ opacity: 0 }}
            animate={{ opacity: 1 }}
            exit={{ opacity: 0 }}
            transition={{ duration: 0.18, ease: FG_EASE }}
            onClick={closePasswordModal}
            className="fixed inset-0 z-50 flex items-center justify-center bg-black/65 p-4 backdrop-blur-sm"
          >
            <motion.div
              role="dialog"
              aria-modal="true"
              aria-labelledby="change-password-title"
              initial={{ opacity: 0, scale: 0.96, y: 10 }}
              animate={{ opacity: 1, scale: 1, y: 0 }}
              exit={{ opacity: 0, scale: 0.96, y: 10 }}
              transition={FG_SPRING}
              onClick={(e) => e.stopPropagation()}
              className="fg-card relative w-full max-w-[440px] rounded-2xl border border-line-strong bg-surface p-5 shadow-2xl sm:p-6"
            >
              <button
                type="button"
                onClick={closePasswordModal}
                disabled={savingPassword}
                aria-label="Close change password form"
                className="absolute top-4 right-4 inline-flex h-8 w-8 items-center justify-center rounded-full border border-line bg-surface-2 text-muted transition-colors hover:bg-surface-3 hover:text-ink disabled:opacity-50"
              >
                <X size={16} />
              </button>

              <div className="pr-10">
                <h2
                  id="change-password-title"
                  className="m-0 text-lg font-semibold tracking-tight text-ink"
                >
                  Change Password
                </h2>
                <p className="mt-1.5 mb-0 text-xs leading-relaxed text-muted">
                  You will use this password to sign in to FinGuard. Choose a strong password with
                  at least 8 characters.
                </p>
              </div>

              {/* Account Identity Pill (Meta / Facebook pattern) */}
              <div className="mt-4 flex items-center justify-between gap-3 rounded-xl border border-line bg-bg px-3.5 py-2.5">
                <div className="flex min-w-0 items-center gap-2.5">
                  <span className="tabular-mono inline-grid h-9 w-9 shrink-0 place-items-center rounded-xl border border-accent-line bg-accent-soft text-xs font-semibold text-accent">
                    {initials}
                  </span>
                  <div className="min-w-0">
                    <div className="truncate text-xs font-semibold text-ink">{user.fullName}</div>
                    <div className="tabular-mono truncate text-[11px] text-muted">{user.email}</div>
                  </div>
                </div>
                <span className="tabular-mono shrink-0 rounded-full border border-accent-line bg-accent-soft px-2 py-0.5 text-[10px] font-medium text-accent uppercase">
                  Wallet
                </span>
              </div>

              <form onSubmit={handlePasswordSubmit} noValidate className="mt-4 flex flex-col gap-3">
                {/* Current Password */}
                <div className="relative">
                  <label htmlFor="cp-current" className="sr-only">
                    Current password
                  </label>
                  <input
                    id="cp-current"
                    type={showCurrentPassword ? 'text' : 'password'}
                    autoComplete="current-password"
                    placeholder="Current password"
                    value={currentPassword}
                    onChange={(e) => {
                      setCurrentPassword(e.target.value);
                      if (passwordError) setPasswordError('');
                    }}
                    className="min-h-11 w-full rounded-xl border border-line-strong bg-[var(--input-bg)] pr-10 pl-3.5 text-sm text-ink outline-none focus:border-accent focus:ring-3 focus:ring-accent-soft"
                  />
                  <button
                    type="button"
                    onClick={() => setShowCurrentPassword((prev) => !prev)}
                    aria-label={showCurrentPassword ? 'Hide current password' : 'Show current password'}
                    className="absolute top-1/2 right-2.5 inline-flex h-7 w-7 -translate-y-1/2 items-center justify-center rounded-lg text-muted transition-colors hover:bg-surface-2 hover:text-ink"
                  >
                    {showCurrentPassword ? <EyeOff size={15} /> : <Eye size={15} />}
                  </button>
                </div>

                {/* New Password with Show/Hide Toggle */}
                <div className="flex flex-col gap-2">
                  <div className="relative">
                    <label htmlFor="cp-new" className="sr-only">
                      New password
                    </label>
                    <input
                      id="cp-new"
                      type={showNewPassword ? 'text' : 'password'}
                      autoComplete="new-password"
                      placeholder="New password"
                      value={newPassword}
                      onChange={(e) => {
                        setNewPassword(e.target.value);
                        if (passwordError) setPasswordError('');
                      }}
                      className="min-h-11 w-full rounded-xl border border-line-strong bg-[var(--input-bg)] pr-10 pl-3.5 text-sm text-ink outline-none focus:border-accent focus:ring-3 focus:ring-accent-soft"
                    />
                    <button
                      type="button"
                      onClick={() => setShowNewPassword((prev) => !prev)}
                      aria-label={showNewPassword ? 'Hide new password' : 'Show new password'}
                      className="absolute top-1/2 right-2.5 inline-flex h-7 w-7 -translate-y-1/2 items-center justify-center rounded-lg text-muted transition-colors hover:bg-surface-2 hover:text-ink"
                    >
                      {showNewPassword ? <EyeOff size={15} /> : <Eye size={15} />}
                    </button>
                  </div>

                  {/* Live Password Attribute Checklist */}
                  <div className="flex flex-wrap gap-1.5">
                    {passwordChecks.map(({ label, met }) => (
                      <span
                        key={label}
                        className={`inline-flex items-center gap-1 rounded-full border px-2 py-0.5 text-[10px] font-medium transition-colors ${
                          met
                            ? 'border-success-line bg-success-soft text-success'
                            : 'border-line bg-bg text-muted'
                        }`}
                      >
                        <Check size={10} className={met ? 'opacity-100' : 'opacity-35'} />
                        <span>{label}</span>
                      </span>
                    ))}
                  </div>
                </div>

                {/* Re-type New Password */}
                <div className="relative">
                  <label htmlFor="cp-confirm" className="sr-only">
                    Re-type new password
                  </label>
                  <input
                    id="cp-confirm"
                    type={showConfirmPassword ? 'text' : 'password'}
                    autoComplete="new-password"
                    placeholder="Re-type new password"
                    value={confirmPassword}
                    onChange={(e) => {
                      setConfirmPassword(e.target.value);
                      if (passwordError) setPasswordError('');
                    }}
                    className="min-h-11 w-full rounded-xl border border-line-strong bg-[var(--input-bg)] pr-10 pl-3.5 text-sm text-ink outline-none focus:border-accent focus:ring-3 focus:ring-accent-soft"
                  />
                  <button
                    type="button"
                    onClick={() => setShowConfirmPassword((prev) => !prev)}
                    aria-label={
                      showConfirmPassword ? 'Hide confirmed password' : 'Show confirmed password'
                    }
                    className="absolute top-1/2 right-2.5 inline-flex h-7 w-7 -translate-y-1/2 items-center justify-center rounded-lg text-muted transition-colors hover:bg-surface-2 hover:text-ink"
                  >
                    {showConfirmPassword ? <EyeOff size={15} /> : <Eye size={15} />}
                  </button>
                </div>

                {passwordError && (
                  <div
                    role="alert"
                    className="flex items-start gap-2 rounded-xl border border-danger-line bg-danger-soft px-3 py-2.5 text-xs leading-relaxed text-danger"
                  >
                    <AlertCircle size={15} className="mt-0.5 shrink-0" />
                    <span>{passwordError}</span>
                  </div>
                )}

                <motion.button
                  type="submit"
                  disabled={savingPassword}
                  whileTap={{ scale: 0.98 }}
                  className="mt-1 inline-flex min-h-11 w-full items-center justify-center rounded-xl bg-action px-4 text-sm font-semibold text-action-ink transition-colors hover:bg-action-hover disabled:opacity-50"
                >
                  {savingPassword ? 'Updating Password…' : 'Change Password'}
                </motion.button>

                <p className="m-0 text-center text-[11px] leading-relaxed text-muted">
                  For your security, you will be signed out and redirected to Sign In after
                  updating your password.
                </p>
              </form>
            </motion.div>
          </motion.div>
        )}
      </AnimatePresence>
    </MotionPage>
  );
}
