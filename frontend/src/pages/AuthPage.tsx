import axios from 'axios';
import {
  AlertCircle,
  ArrowRight,
  Eye,
  EyeOff,
  Loader2,
} from 'lucide-react';
import { AnimatePresence, motion } from 'motion/react';
import { FormEvent, useEffect, useMemo, useState } from 'react';
import { useNavigate, useSearchParams } from 'react-router-dom';
import { ThemeToggleButton } from '../components/AppShell';
import { AuthHaloBackground } from '../components/AuthHaloBackground';
import { BrandLockup } from '../components/BrandMark';
import { FG_EASE, FG_SPRING } from '../components/MotionPrimitives';
import BlurText from '../components/react-bits/BlurText';
import ShinyText from '../components/react-bits/ShinyText';
import { apiClient } from '../lib/api-client';
import { getSafeReturnUrl } from '../lib/format';
import { useAuthStore } from '../store/auth.store';
import { useUiStore } from '../store/ui.store';
import type { AuthResponse, AuthUser } from '../types';

type AuthMode = 'login' | 'register';
type AuthFieldErrors = {
  fullName?: string;
  email?: string;
  password?: string;
};

const PASSWORD_REGEX = /^(?=.*[a-z])(?=.*[A-Z])(?=.*\d)(?=.*[^A-Za-z0-9]).+$/;

function parseAuthError(error: unknown): {
  message: string;
  field?: keyof AuthFieldErrors;
  isConflict: boolean;
} {
  if (axios.isAxiosError(error)) {
    const status = error.response?.status;
    if (status === 409) {
      return {
        message: 'Email already registered.',
        field: 'email',
        isConflict: true,
      };
    }
    if (status === 401) {
      return {
        message: 'Incorrect email or password.',
        field: 'password',
        isConflict: false,
      };
    }
    const rawMsg = error.response?.data?.message;
    const text =
      Array.isArray(rawMsg) && rawMsg.length > 0
        ? String(rawMsg[0])
        : typeof rawMsg === 'string' && rawMsg.trim()
          ? rawMsg
          : '';
    if (text) {
      const lower = text.toLowerCase();
      if (lower.includes('name')) return { message: text, field: 'fullName', isConflict: false };
      if (lower.includes('email')) return { message: text, field: 'email', isConflict: false };
      if (lower.includes('password')) return { message: text, field: 'password', isConflict: false };
      return { message: text, isConflict: false };
    }
    if (!error.response) {
      return {
        message: 'Unable to connect right now. Please try again.',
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
  const startStubSession = useAuthStore((s) => s.startStubSession);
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
  const [fieldErrors, setFieldErrors] = useState<AuthFieldErrors>({});
  const [formError, setFormError] = useState('');
  const [isConflictError, setIsConflictError] = useState(false);
  const [submitting, setSubmitting] = useState(false);

  const reasonExpired = searchParams.get('reason') === 'session_expired' || sessionExpiredFlag;
  const returnUrl = getSafeReturnUrl(searchParams.get('returnUrl'));

  useEffect(() => {
    setMode(defaultMode);
  }, [defaultMode]);

  const passwordStrength = useMemo(() => {
    const checks = [
      { ok: password.length >= 8, label: '8+ chars' },
      { ok: /[A-Z]/.test(password), label: 'uppercase' },
      { ok: /[a-z]/.test(password), label: 'lowercase' },
      { ok: /\d/.test(password), label: 'number' },
      { ok: /[^A-Za-z0-9]/.test(password), label: 'symbol' },
    ];
    const score = checks.filter((c) => c.ok).length;
    const missing = checks.filter((c) => !c.ok).map((c) => c.label);
    const percent = (score / checks.length) * 100;
    const barColor =
      score === 5 ? 'bg-success' : score >= 3 ? 'bg-warning' : score >= 1 ? 'bg-danger' : 'bg-line-strong';
    const hint =
      score === 5
        ? 'Strong password — ready to create account.'
        : password.length === 0
          ? 'Use 8+ chars with uppercase, lowercase, number, and symbol.'
          : `Add ${missing.join(', ')} to make it strong.`;
    return { score, percent, barColor, hint, isStrong: score === 5 };
  }, [password]);

  const switchMode = (nextMode: AuthMode) => {
    if (submitting) return;
    setMode(nextMode);
    setPassword('');
    setFieldErrors({});
    setFormError('');
    setIsConflictError(false);
  };

  const handleStubLogin = () => {
    startStubSession();
    acknowledgeSessionExpired();
    if (searchParams.has('reason')) {
      searchParams.delete('reason');
      setSearchParams(searchParams, { replace: true });
    }
    showToast('Signed in with demo account');
    navigate(returnUrl, { replace: true });
  };

  const handleSubmit = async (event: FormEvent<HTMLFormElement>) => {
    event.preventDefault();
    setFieldErrors({});
    setFormError('');
    setIsConflictError(false);

    const form = event.currentTarget;
    const trimmedEmail = email.trim();
    const normalizedName = fullName.trim().replace(/\s+/g, ' ');
    const nextErrors: AuthFieldErrors = {};

    // Native HTML5 Constraint Validation + domain rules
    const nameEl = form.elements.namedItem('fullName') as HTMLInputElement | null;
    const emailEl = form.elements.namedItem('email') as HTMLInputElement | null;
    const passEl = form.elements.namedItem('password') as HTMLInputElement | null;

    if (mode === 'register') {
      if (!normalizedName || nameEl?.validity.valueMissing) {
        nextErrors.fullName = 'Required';
      } else if (normalizedName.length < 2 || normalizedName.length > 80 || nameEl?.validity.tooShort || nameEl?.validity.tooLong) {
        nextErrors.fullName = 'Must be 2–80 characters';
      }
    }

    if (!trimmedEmail || emailEl?.validity.valueMissing) {
      nextErrors.email = 'Required';
    } else if (emailEl?.validity.typeMismatch || !/^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(trimmedEmail) || trimmedEmail.length > 254) {
      nextErrors.email = 'Enter a valid email';
    }

    if (!password || passEl?.validity.valueMissing) {
      nextErrors.password = 'Required';
    } else if (password.length > 72 || passEl?.validity.tooLong) {
      nextErrors.password = 'Max 72 characters';
    } else if (mode === 'register' && (password.length < 8 || !PASSWORD_REGEX.test(password))) {
      nextErrors.password = 'Too weak';
    }

    if (Object.keys(nextErrors).length > 0) {
      setFieldErrors(nextErrors);
      const firstInvalid = nextErrors.fullName
        ? nameEl
        : nextErrors.email
          ? emailEl
          : passEl;
      firstInvalid?.focus();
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
      if (parsed.field) {
        setFieldErrors({ [parsed.field]: parsed.message });
      } else {
        setFormError(parsed.message);
      }
      setIsConflictError(parsed.isConflict);
    } finally {
      setSubmitting(false);
    }
  };

  return (
    <div className="relative flex min-h-[100svh] flex-col overflow-hidden bg-bg">
      {/* Full-Bleed Continuous 04 Nighty night ShaderGradient */}
      <AuthHaloBackground theme={theme} />

      <a
        href="#auth-heading"
        className="fixed top-3 left-3 z-50 -translate-y-40 rounded-lg bg-action px-3.5 py-2.5 text-sm font-semibold text-action-ink transition-transform focus:translate-y-0"
      >
        Skip to authentication form
      </a>

      {/* Unified Equal-Edge Container (max-w-[1060px] centered — eliminates middle chasm) */}
      <div className="relative z-10 mx-auto flex w-full max-w-[1060px] flex-1 flex-col px-5 py-6 sm:px-10 sm:py-8">
        {/* Top Bar: Animated Rail Glide Intro Brand Lockup */}
        <header className="flex items-center justify-between gap-4">
          <BrandLockup layout="horizontal" size="md" animation="intro" />
        </header>

        {/* Centered Two-Column Composition with Tight Hairline Seam */}
        <div className="my-auto grid grid-cols-1 items-center py-8 min-[900px]:grid-cols-[minmax(0,1.08fr)_1px_minmax(360px,400px)] min-[900px]:gap-10 lg:gap-14">
          {/* Left Editorial Statement (Desktop >= 900px) */}
          <aside
            aria-label="FinGuard wallet overview"
            className="hidden min-w-0 flex-col justify-center min-[900px]:flex"
          >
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

            <h1 className="m-0 mb-5 text-[clamp(34px,3.6vw,48px)] leading-[1.06] font-semibold tracking-[-0.03em] text-ink">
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
            <p className="m-0 max-w-[44ch] text-base leading-relaxed text-ink/80">
              Open your VND wallet in seconds, send and receive money effortlessly, and share your
              personal FinGuard QR code anywhere.
            </p>
          </aside>

          {/* Whisper-Thin Gradient Hairline Divider (Desktop >= 900px) */}
          <div
            aria-hidden="true"
            className="hidden h-72 w-px bg-gradient-to-b from-transparent via-line-strong to-transparent min-[900px]:block"
          />

          {/* Right Floating Auth Form — Zero Box Background, Crisp Contrast */}
          <main className="mx-auto flex w-full max-w-[400px] min-w-0 flex-col gap-5 min-[900px]:mx-0">
            <div>
              <h2
                id="auth-heading"
                className="m-0 text-2xl font-semibold tracking-[-0.025em] text-ink"
              >
                {mode === 'login' ? 'Welcome back' : 'Create your wallet'}
              </h2>
              <p className="mt-1.5 text-sm text-ink/75">
                {mode === 'login'
                  ? 'Sign in with your email and password to open your wallet.'
                  : 'Set up your account and personal VND wallet in one step.'}
              </p>
            </div>

            {reasonExpired && (
              <div
                role="alert"
                className="flex items-start gap-2.5 rounded-xl border border-warning-line bg-warning-soft px-3.5 py-3 text-xs leading-relaxed backdrop-blur-md"
                style={{ color: 'var(--warning-ink)' }}
              >
                <AlertCircle size={16} className="mt-0.5 shrink-0 text-warning" />
                <span>
                  Your session expired or your account is no longer active. Please sign in again.
                </span>
              </div>
            )}

            {/* Frosted Segmented Mode Switch Hovering Above Gradient */}
            <div
              role="tablist"
              aria-label="Authentication mode"
              className="grid grid-cols-2 gap-1 rounded-xl border border-line-strong bg-bg/45 p-1 backdrop-blur-md"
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
                      active ? 'text-ink' : 'text-ink/70 hover:text-ink'
                    }`}
                  >
                    {active && (
                      <motion.span
                        layoutId="auth-mode-pill"
                        transition={FG_SPRING}
                        className="pointer-events-none absolute inset-0 rounded-lg border border-line-strong bg-surface/85 shadow-xs backdrop-blur-sm"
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
                      <div className="flex items-baseline justify-between gap-2">
                        <label htmlFor="auth-fullname" className="text-[13px] font-medium text-ink/85">
                          Full Name
                        </label>
                        {fieldErrors.fullName && (
                          <span role="alert" className="text-right text-xs font-medium text-danger">
                            {fieldErrors.fullName}
                          </span>
                        )}
                      </div>
                      <input
                        id="auth-fullname"
                        name="fullName"
                        type="text"
                        autoComplete="name"
                        minLength={2}
                        maxLength={80}
                        placeholder="Alex Vu"
                        value={fullName}
                        aria-invalid={Boolean(fieldErrors.fullName)}
                        onChange={(e) => {
                          setFullName(e.target.value);
                          if (fieldErrors.fullName) setFieldErrors((p) => ({ ...p, fullName: undefined }));
                        }}
                        disabled={submitting}
                        required
                        className={`min-h-11 w-full rounded-xl border bg-bg/55 px-3.5 text-sm text-ink placeholder:text-muted backdrop-blur-md transition outline-none focus:bg-bg/80 focus:ring-3 ${
                          fieldErrors.fullName
                            ? 'border-danger focus:border-danger focus:ring-danger-soft'
                            : 'border-line-strong hover:border-ink/40 focus:border-accent focus:ring-accent-soft'
                        }`}
                      />
                    </div>
                  </motion.div>
                )}
              </AnimatePresence>

              <div className="flex flex-col gap-1.5">
                <div className="flex items-baseline justify-between gap-2">
                  <label htmlFor="auth-email" className="text-[13px] font-medium text-ink/85">
                    Email address
                  </label>
                  {fieldErrors.email && (
                    <span role="alert" className="text-right text-xs font-medium text-danger">
                      {fieldErrors.email}
                      {isConflictError && (
                        <button
                          type="button"
                          onClick={() => switchMode('login')}
                          className="ml-1.5 font-semibold text-accent underline"
                        >
                          Sign in
                        </button>
                      )}
                    </span>
                  )}
                </div>
                <input
                  id="auth-email"
                  name="email"
                  type="email"
                  autoComplete="email"
                  maxLength={254}
                  placeholder="you@finguard.example"
                  value={email}
                  aria-invalid={Boolean(fieldErrors.email)}
                  onChange={(e) => {
                    setEmail(e.target.value);
                    if (fieldErrors.email) {
                      setFieldErrors((p) => ({ ...p, email: undefined }));
                      setIsConflictError(false);
                    }
                  }}
                  disabled={submitting}
                  required
                  className={`min-h-11 w-full rounded-xl border bg-bg/55 px-3.5 text-sm text-ink placeholder:text-muted backdrop-blur-md transition outline-none focus:bg-bg/80 focus:ring-3 ${
                    fieldErrors.email
                      ? 'border-danger focus:border-danger focus:ring-danger-soft'
                      : 'border-line-strong hover:border-ink/40 focus:border-accent focus:ring-accent-soft'
                  }`}
                />
              </div>

              <div className="flex flex-col gap-1.5">
                <div className="flex items-baseline justify-between gap-2">
                  <label htmlFor="auth-password" className="text-[13px] font-medium text-ink/85">
                    Password
                  </label>
                  {fieldErrors.password && (
                    <span role="alert" className="text-right text-xs font-medium text-danger">
                      {fieldErrors.password}
                    </span>
                  )}
                </div>
                <div className="relative flex items-center">
                  <input
                    id="auth-password"
                    name="password"
                    type={showPassword ? 'text' : 'password'}
                    autoComplete={mode === 'login' ? 'current-password' : 'new-password'}
                    minLength={mode === 'register' ? 8 : undefined}
                    maxLength={72}
                    placeholder="Enter your password"
                    value={password}
                    aria-invalid={Boolean(fieldErrors.password)}
                    onChange={(e) => {
                      setPassword(e.target.value);
                      if (fieldErrors.password) setFieldErrors((p) => ({ ...p, password: undefined }));
                    }}
                    disabled={submitting}
                    required
                    className={`min-h-11 w-full rounded-xl border bg-bg/55 pr-11 pl-3.5 text-sm text-ink placeholder:text-muted backdrop-blur-md transition outline-none focus:bg-bg/80 focus:ring-3 ${
                      fieldErrors.password
                        ? 'border-danger focus:border-danger focus:ring-danger-soft'
                        : 'border-line-strong hover:border-ink/40 focus:border-accent focus:ring-accent-soft'
                    }`}
                  />
                  <button
                    type="button"
                    aria-label={showPassword ? 'Hide password' : 'Show password'}
                    onClick={() => setShowPassword((prev) => !prev)}
                    className="absolute right-1.5 inline-flex h-8.5 w-8.5 items-center justify-center rounded-lg text-ink/70 transition hover:text-ink"
                  >
                    {showPassword ? <EyeOff size={17} /> : <Eye size={17} />}
                  </button>
                </div>

                <AnimatePresence initial={false}>
                  {mode === 'register' && (
                    <motion.div
                      key="pw-strength"
                      initial={{ opacity: 0, height: 0 }}
                      animate={{ opacity: 1, height: 'auto' }}
                      exit={{ opacity: 0, height: 0 }}
                      transition={{ duration: 0.24, ease: FG_EASE }}
                      aria-live="polite"
                      className="overflow-hidden"
                    >
                      <div className="mt-2 flex flex-col gap-1.5">
                        <div
                          role="progressbar"
                          aria-label="Password strength"
                          aria-valuemin={0}
                          aria-valuemax={5}
                          aria-valuenow={passwordStrength.score}
                          className="h-1.5 w-full overflow-hidden rounded-full bg-bg/60"
                        >
                          <motion.div
                            initial={false}
                            animate={{ width: `${passwordStrength.percent}%` }}
                            transition={{ duration: 0.25, ease: FG_EASE }}
                            className={`h-full rounded-full transition-colors duration-200 ${passwordStrength.barColor}`}
                          />
                        </div>
                        <p
                          className={`m-0 truncate text-xs transition-colors ${
                            passwordStrength.isStrong ? 'text-success' : 'text-ink/75'
                          }`}
                        >
                          {passwordStrength.hint}
                        </p>
                      </div>
                    </motion.div>
                  )}
                </AnimatePresence>
              </div>

              {formError && (
                <p role="alert" className="m-0 text-xs font-medium text-danger">
                  {formError}
                </p>
              )}

              <motion.button
                type="submit"
                disabled={submitting}
                whileHover={{ y: -1.5 }}
                whileTap={{ scale: 0.98 }}
                transition={FG_SPRING}
                className="group mt-1 inline-flex min-h-11.5 w-full items-center justify-center gap-2 rounded-xl bg-action px-4 text-sm font-semibold text-action-ink shadow-md transition-colors hover:bg-action-hover disabled:opacity-60"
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
          </main>
        </div>
      </div>

      {/* Bare Theme Toggle Icon in Bottom-Left Corner */}
      <div className="fixed bottom-3 left-3 z-30">
        <ThemeToggleButton bare iconSize={22} />
      </div>

      {/* Subtle Corner Demo Trigger (Outside Production Auth Form) */}
      <button
        type="button"
        disabled={submitting}
        onClick={handleStubLogin}
        className="fixed right-3 bottom-2.5 z-30 text-[11px] font-medium text-ink/40 underline-offset-2 transition-colors hover:text-accent hover:underline disabled:opacity-40"
      >
        Demo preview
      </button>
    </div>
  );
}
