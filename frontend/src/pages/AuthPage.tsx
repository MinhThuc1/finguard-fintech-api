import axios from 'axios';
import {
  AlertCircle,
  ArrowRight,
  Check,
  Eye,
  EyeOff,
  Loader2,
  ShieldCheck,
} from 'lucide-react';
import { AnimatePresence, motion } from 'motion/react';
import { FormEvent, useEffect, useMemo, useState } from 'react';
import { useNavigate, useSearchParams } from 'react-router-dom';
import { BrandMark, ThemeToggleButton } from '../components/AppShell';
import { FG_EASE, FG_SPRING } from '../components/MotionPrimitives';
import BlurText from '../components/react-bits/BlurText';
import ShinyText from '../components/react-bits/ShinyText';
import SpotlightCard from '../components/react-bits/SpotlightCard';
import { apiClient } from '../lib/api-client';
import { getSafeReturnUrl } from '../lib/format';
import { useAuthStore } from '../store/auth.store';
import { useUiStore } from '../store/ui.store';
import type { AuthResponse, AuthUser } from '../types';

type AuthMode = 'login' | 'register';

const PASSWORD_REGEX = /^(?=.*[a-z])(?=.*[A-Z])(?=.*\d)(?=.*[^A-Za-z0-9]).+$/;

function parseAuthError(error: unknown): { message: string; isConflict: boolean } {
  if (axios.isAxiosError(error)) {
    const status = error.response?.status;
    if (status === 409) {
      return {
        message: 'An account with this email already exists. Try signing in.',
        isConflict: true,
      };
    }
    const rawMsg = error.response?.data?.message;
    if (Array.isArray(rawMsg) && rawMsg.length > 0) {
      return { message: String(rawMsg[0]), isConflict: false };
    }
    if (typeof rawMsg === 'string' && rawMsg.trim()) {
      return { message: rawMsg, isConflict: false };
    }
    if (!error.response) {
      return {
        message: 'Unable to reach FinGuard API. Please verify the server is running and try again.',
        isConflict: false,
      };
    }
  }
  return { message: 'Something went wrong. Please try again.', isConflict: false };
}

export function AuthPage({ defaultMode = 'login' }: { defaultMode?: AuthMode }) {
  const [searchParams, setSearchParams] = useSearchParams();
  const navigate = useNavigate();

  const setSession = useAuthStore((s) => s.setSession);
  const setUser = useAuthStore((s) => s.setUser);
  const sessionExpiredFlag = useAuthStore((s) => s.sessionExpired);
  const acknowledgeSessionExpired = useAuthStore((s) => s.acknowledgeSessionExpired);
  const showToast = useUiStore((s) => s.showToast);
  const theme = useUiStore((s) => s.theme);

  const [mode, setMode] = useState<AuthMode>(defaultMode);
  const [fullName, setFullName] = useState('');
  const [email, setEmail] = useState('');
  const [password, setPassword] = useState('');
  const [showPassword, setShowPassword] = useState(false);
  const [error, setError] = useState('');
  const [isConflictError, setIsConflictError] = useState(false);
  const [submitting, setSubmitting] = useState(false);

  const reasonExpired = searchParams.get('reason') === 'session_expired' || sessionExpiredFlag;
  const returnUrl = getSafeReturnUrl(searchParams.get('returnUrl'));

  useEffect(() => {
    setMode(defaultMode);
  }, [defaultMode]);

  const passwordRules = useMemo(
    () => [
      { ok: password.length >= 8, label: '8+ characters' },
      { ok: /[A-Z]/.test(password), label: 'Uppercase letter' },
      { ok: /[a-z]/.test(password), label: 'Lowercase letter' },
      { ok: /\d/.test(password), label: 'Number (0-9)' },
      { ok: /[^A-Za-z0-9]/.test(password), label: 'Special character' },
    ],
    [password],
  );

  const switchMode = (nextMode: AuthMode) => {
    if (submitting) return;
    setMode(nextMode);
    setPassword('');
    setError('');
    setIsConflictError(false);
  };

  const handleSubmit = async (event: FormEvent<HTMLFormElement>) => {
    event.preventDefault();
    setError('');
    setIsConflictError(false);

    const trimmedEmail = email.trim();
    const normalizedName = fullName.trim().replace(/\s+/g, ' ');

    if (mode === 'register' && (normalizedName.length < 2 || normalizedName.length > 80)) {
      setError('Full name must be between 2 and 80 characters.');
      return;
    }

    if (!trimmedEmail || !/^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(trimmedEmail) || trimmedEmail.length > 254) {
      setError('Please enter a valid email address.');
      return;
    }

    if (!password || password.length > 72) {
      setError('Please enter a valid password (up to 72 characters).');
      return;
    }

    if (mode === 'register' && (password.length < 8 || !PASSWORD_REGEX.test(password))) {
      setError(
        'Password must be at least 8 characters and include uppercase, lowercase, number, and special character.',
      );
      return;
    }

    setSubmitting(true);
    try {
      const endpoint = mode === 'register' ? '/auth/register' : '/auth/login';
      const payload =
        mode === 'register'
          ? { fullName: normalizedName, email: trimmedEmail, password }
          : { email: trimmedEmail, password };

      const { data } = await apiClient.post<AuthResponse>(endpoint, payload);
      setSession(data.accessToken, data.user);

      const profile = await apiClient.get<{ user: AuthUser }>('/auth/me', {
        headers: { Authorization: `Bearer ${data.accessToken}` },
      });
      setUser(profile.data.user);
      acknowledgeSessionExpired();

      if (searchParams.has('reason')) {
        searchParams.delete('reason');
        setSearchParams(searchParams, { replace: true });
      }

      showToast(mode === 'register' ? 'Account and VND wallet created' : 'Signed in to FinGuard');
      navigate(returnUrl, { replace: true });
    } catch (requestError) {
      const parsed = parseAuthError(requestError);
      setError(parsed.message);
      setIsConflictError(parsed.isConflict);
    } finally {
      setSubmitting(false);
    }
  };

  return (
    <div className="grid min-h-[100svh] grid-cols-1 min-[900px]:grid-cols-[minmax(0,7fr)_minmax(390px,5fr)]">
      <a
        href="#auth-heading"
        className="fixed top-3 left-3 z-50 -translate-y-40 rounded-lg bg-action px-3.5 py-2.5 text-sm font-semibold text-action-ink transition-transform focus:translate-y-0"
      >
        Skip to authentication form
      </a>

      {/* Left Product Panel (Desktop >= 900px) */}
      <aside
        aria-label="FinGuard wallet overview"
        className="fg-auth-hero hidden flex-col justify-between border-r border-line px-[clamp(28px,4.5vw,84px)] py-10 min-[900px]:flex"
      >
        <div className="inline-flex items-center gap-2.5 text-lg font-semibold tracking-tight text-ink">
          <BrandMark />
          <span>FinGuard</span>
        </div>

        <div className="my-auto max-w-[540px] py-10">
          <div className="tabular-mono mb-4 inline-flex items-center gap-2 text-xs tracking-[0.06em] text-accent uppercase">
            <span className="h-2 w-2 rounded-[2px] bg-accent" aria-hidden="true" />
            <ShinyText
              text="Personal VND Wallet"
              trigger="view"
              color={theme === 'dark' ? '#dfb45f' : '#8f6414'}
              shineColor={theme === 'dark' ? '#fff4d4' : '#d9a43b'}
              speed={1.8}
              shineWidth={28}
              glow={0}
            />
          </div>

          <h1 className="m-0 mb-4 text-[clamp(32px,3.6vw,46px)] leading-[1.08] font-semibold tracking-[-0.03em] text-ink">
            <BlurText
              text="Send, receive, and track VND without friction."
              trigger="load"
              animateBy="words"
              direction="top"
              delay={45}
              blur={5}
              distance={14}
              stepDuration={0.32}
            />
          </h1>
          <p className="m-0 mb-8 max-w-[46ch] text-base leading-relaxed text-muted">
            Create your account and VND wallet atomically, verify live sessions with Bearer JWT,
            and share your personal single-identifier FinGuard Receive QR.
          </p>

          <motion.div
            initial={{ opacity: 0, y: 18 }}
            animate={{ opacity: 1, y: 0 }}
            transition={{ duration: 0.48, delay: 0.16, ease: FG_EASE }}
          >
            <SpotlightCard
              theme={theme}
              spotlightColor={theme === 'dark' ? '#dfb45f' : '#c99738'}
              intensity={theme === 'dark' ? 0.14 : 0.12}
              spotlightSize={280}
              borderGlow={0.45}
              smoothing={0.22}
              className="rounded-2xl! border border-line bg-surface! p-5!"
            >
              <div className="grid gap-4">
                <div className="flex items-center justify-between border-b border-line pb-3.5">
                  <div>
                    <div className="text-xs text-muted">VND Wallet Preview</div>
                    <div className="tabular-mono mt-0.5 text-2xl font-semibold tracking-tight text-ink">
                      0 VND
                    </div>
                  </div>
                  <span className="tabular-mono rounded-full border border-success-line bg-success-soft px-2.5 py-0.5 text-[11px] font-medium text-success uppercase">
                    Active
                  </span>
                </div>

                <div className="grid grid-cols-3 gap-2.5">
                  <div className="rounded-xl border border-line bg-bg px-3 py-2.5">
                    <div className="tabular-mono text-[10px] text-muted-subtle uppercase">Session</div>
                    <div className="tabular-mono mt-1 text-xs font-medium text-ink">Bearer JWT · 1h</div>
                  </div>
                  <div className="rounded-xl border border-line bg-bg px-3 py-2.5">
                    <div className="tabular-mono text-[10px] text-muted-subtle uppercase">Currency</div>
                    <div className="tabular-mono mt-1 text-xs font-medium text-ink">Exact BigInt VND</div>
                  </div>
                  <div className="rounded-xl border border-line bg-bg px-3 py-2.5">
                    <div className="tabular-mono text-[10px] text-muted-subtle uppercase">Guard</div>
                    <div className="mt-1 text-xs font-semibold text-ink">Active-User Check</div>
                  </div>
                </div>
              </div>
            </SpotlightCard>
          </motion.div>
        </div>

        <div className="text-xs text-muted-subtle">
          Atomic VND wallet creation · bcrypt password hashing · Swagger OpenAPI
        </div>
      </aside>

      {/* Right Auth Form Pane */}
      <main className="flex min-h-[100svh] min-w-0 flex-col justify-start bg-surface px-4 py-6 sm:px-10 sm:py-8 min-[900px]:justify-center min-[900px]:px-10">
        <div className="mx-auto flex w-full max-w-[400px] min-w-0 flex-col gap-5">
          <div className="flex items-center justify-between gap-3">
            <div className="inline-flex items-center gap-2.5 text-lg font-semibold tracking-tight text-ink min-[900px]:hidden">
              <BrandMark />
              <span>FinGuard</span>
            </div>
            <div className="ml-auto">
              <ThemeToggleButton showLabel />
            </div>
          </div>

          <div>
            <h2
              id="auth-heading"
              className="m-0 text-2xl font-semibold tracking-[-0.025em] text-ink"
            >
              {mode === 'login' ? 'Welcome back' : 'Create your wallet'}
            </h2>
            <p className="mt-1.5 text-sm text-muted">
              {mode === 'login'
                ? 'Sign in with your registered email and password to access your VND wallet.'
                : 'Creates your user account and an empty VND wallet in one atomic transaction.'}
            </p>
          </div>

          {reasonExpired && (
            <div
              role="alert"
              className="flex items-start gap-2.5 rounded-xl border border-warning-line bg-warning-soft px-3.5 py-3 text-xs leading-relaxed"
              style={{ color: 'var(--warning-ink)' }}
            >
              <AlertCircle size={16} className="mt-0.5 shrink-0 text-warning" />
              <span>
                Your session expired or your account is no longer active. Please sign in again.
              </span>
            </div>
          )}

          {/* Segmented Mode Switch with Sliding Spring Pill */}
          <div
            role="tablist"
            aria-label="Authentication mode"
            className="grid grid-cols-2 gap-1 rounded-xl border border-line bg-surface-2 p-1"
          >
            {(['login', 'register'] as const).map((tab) => {
              const active = mode === tab;
              return (
                <button
                  key={tab}
                  type="button"
                  role="tab"
                  aria-selected={active}
                  disabled={submitting}
                  onClick={() => switchMode(tab)}
                  className={`relative min-h-11 rounded-lg text-sm font-semibold whitespace-nowrap transition-colors sm:min-h-9.5 ${
                    active ? 'text-ink' : 'text-muted hover:text-ink'
                  }`}
                >
                  {active && (
                    <motion.span
                      layoutId="auth-mode-pill"
                      transition={FG_SPRING}
                      className="pointer-events-none absolute inset-0 rounded-lg border border-line bg-surface shadow-xs"
                    />
                  )}
                  <span className="relative z-10">
                    {tab === 'login' ? 'Sign In' : 'Create Account'}
                  </span>
                </button>
              );
            })}
          </div>

          <form onSubmit={handleSubmit} noValidate className="flex flex-col gap-4">
            <AnimatePresence initial={false}>
              {mode === 'register' && (
                <motion.div
                  key="fullname-field"
                  initial={{ opacity: 0, height: 0 }}
                  animate={{ opacity: 1, height: 'auto' }}
                  exit={{ opacity: 0, height: 0 }}
                  transition={{ duration: 0.24, ease: FG_EASE }}
                  className="overflow-hidden"
                >
                  <div className="flex flex-col gap-1.5 pb-0.5">
                    <label htmlFor="auth-fullname" className="text-[13px] font-medium text-muted">
                      Full Name
                    </label>
                    <input
                      id="auth-fullname"
                      type="text"
                      autoComplete="name"
                      minLength={2}
                      maxLength={80}
                      placeholder="Alex Vu"
                      value={fullName}
                      onChange={(e) => setFullName(e.target.value)}
                      disabled={submitting}
                      required
                      className="min-h-11 w-full rounded-xl border border-line-strong bg-[var(--input-bg)] px-3.5 text-sm text-ink transition outline-none hover:border-muted-subtle focus:border-accent focus:bg-[var(--input-focus-bg)] focus:ring-3 focus:ring-accent-soft"
                    />
                  </div>
                </motion.div>
              )}
            </AnimatePresence>

            <div className="flex flex-col gap-1.5">
              <label htmlFor="auth-email" className="text-[13px] font-medium text-muted">
                Email address
              </label>
              <input
                id="auth-email"
                type="email"
                autoComplete="email"
                maxLength={254}
                placeholder="you@finguard.example"
                value={email}
                onChange={(e) => setEmail(e.target.value)}
                disabled={submitting}
                required
                className="min-h-11 w-full rounded-xl border border-line-strong bg-[var(--input-bg)] px-3.5 text-sm text-ink transition outline-none hover:border-muted-subtle focus:border-accent focus:bg-[var(--input-focus-bg)] focus:ring-3 focus:ring-accent-soft"
              />
            </div>

            <div className="flex flex-col gap-1.5">
              <label htmlFor="auth-password" className="text-[13px] font-medium text-muted">
                Password
              </label>
              <div className="relative flex items-center">
                <input
                  id="auth-password"
                  type={showPassword ? 'text' : 'password'}
                  autoComplete={mode === 'login' ? 'current-password' : 'new-password'}
                  maxLength={72}
                  placeholder="Enter your password"
                  value={password}
                  onChange={(e) => setPassword(e.target.value)}
                  disabled={submitting}
                  required
                  className="min-h-11 w-full rounded-xl border border-line-strong bg-[var(--input-bg)] pr-11 pl-3.5 text-sm text-ink transition outline-none hover:border-muted-subtle focus:border-accent focus:bg-[var(--input-focus-bg)] focus:ring-3 focus:ring-accent-soft"
                />
                <button
                  type="button"
                  aria-label={showPassword ? 'Hide password' : 'Show password'}
                  onClick={() => setShowPassword((prev) => !prev)}
                  className="absolute right-1.5 inline-grid h-8.5 w-8.5 place-items-center rounded-lg text-muted transition hover:bg-[var(--hover-wash)] hover:text-ink"
                >
                  {showPassword ? <EyeOff size={17} /> : <Eye size={17} />}
                </button>
              </div>

              <AnimatePresence initial={false}>
                {mode === 'register' && (
                  <motion.div
                    key="pw-rules"
                    initial={{ opacity: 0, height: 0 }}
                    animate={{ opacity: 1, height: 'auto' }}
                    exit={{ opacity: 0, height: 0 }}
                    transition={{ duration: 0.24, ease: FG_EASE }}
                    aria-live="polite"
                    className="overflow-hidden"
                  >
                    <div className="mt-1.5 grid grid-cols-1 gap-x-3 gap-y-1.5 text-xs text-muted min-[380px]:grid-cols-2">
                      {passwordRules.map((rule) => (
                        <div
                          key={rule.label}
                          className={`flex items-center gap-1.5 transition-colors ${rule.ok ? 'text-success' : ''}`}
                        >
                          {rule.ok ? (
                            <motion.span
                              initial={{ scale: 0.6, opacity: 0 }}
                              animate={{ scale: 1, opacity: 1 }}
                              transition={FG_SPRING}
                              className="inline-flex"
                            >
                              <Check size={13} />
                            </motion.span>
                          ) : (
                            <span className="w-3 text-center">·</span>
                          )}
                          <span>{rule.label}</span>
                        </div>
                      ))}
                    </div>
                  </motion.div>
                )}
              </AnimatePresence>
            </div>

            <AnimatePresence>
              {error && (
                <motion.div
                  key={error}
                  role="alert"
                  initial={{ opacity: 0, y: -6 }}
                  animate={{ opacity: 1, y: 0 }}
                  exit={{ opacity: 0, y: -6 }}
                  transition={{ duration: 0.2, ease: FG_EASE }}
                  className="flex items-start gap-2.5 rounded-xl border border-danger-line bg-danger-soft px-3.5 py-3 text-xs leading-relaxed"
                  style={{ color: 'var(--danger-ink)' }}
                >
                  <AlertCircle size={16} className="mt-0.5 shrink-0 text-danger" />
                  <div className="flex-1">
                    <span>{error}</span>
                    {isConflictError && (
                      <button
                        type="button"
                        onClick={() => switchMode('login')}
                        className="ml-2 font-semibold text-accent underline"
                      >
                        Switch to Sign In
                      </button>
                    )}
                  </div>
                </motion.div>
              )}
            </AnimatePresence>

            <motion.button
              type="submit"
              disabled={submitting}
              whileHover={{ y: -1.5 }}
              whileTap={{ scale: 0.98 }}
              transition={FG_SPRING}
              className="group mt-1 inline-flex min-h-11.5 w-full items-center justify-center gap-2 rounded-xl bg-action px-4 text-sm font-semibold text-action-ink transition-colors hover:bg-action-hover disabled:opacity-60"
            >
              {submitting ? (
                <>
                  <Loader2 size={16} className="animate-spin" />
                  <span>Processing…</span>
                </>
              ) : (
                <>
                  <span>{mode === 'login' ? 'Sign In' : 'Create Account'}</span>
                  <ArrowRight
                    size={16}
                    className="transition-transform duration-150 group-hover:translate-x-0.5"
                  />
                </>
              )}
            </motion.button>
          </form>

          <div className="flex items-center gap-2 border-t border-line pt-3.5 text-xs text-muted">
            <ShieldCheck size={15} className="shrink-0 text-accent" />
            <span>Passwords are hashed with bcrypt before storage.</span>
          </div>
        </div>
      </main>
    </div>
  );
}
