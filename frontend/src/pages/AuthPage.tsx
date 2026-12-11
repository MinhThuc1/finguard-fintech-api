import axios from 'axios';
import {
  AlertCircle,
  ArrowRight,
  CheckCircle2,
  Eye,
  EyeOff,
  Loader2,
  MailCheck,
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
      const code = error.response?.data?.code;
      const rawMessage = error.response?.data?.message;
      if (
        code === 'ACCOUNT_NOT_ACTIVE' ||
        (typeof rawMessage === 'string' && rawMessage.toLowerCase().includes('pending'))
      ) {
        return {
          message: 'Your email is not verified yet. Please verify your email before signing in.',
          field: 'email',
          isConflict: false,
        };
      }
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
  const [pendingVerificationEmail, setPendingVerificationEmail] = useState<string | null>(null);
  const [verificationToken, setVerificationToken] = useState('');
  const [devVerificationToken, setDevVerificationToken] = useState<string | null>(null);
  const [verifying, setVerifying] = useState(false);
  const [resending, setResending] = useState(false);
  const [verifiedNotice, setVerifiedNotice] = useState(false);

  const reasonExpired = searchParams.get('reason') === 'session_expired' || sessionExpiredFlag;
  const reasonPasswordChanged = searchParams.get('reason') === 'password_changed';
  const urlVerifyToken = searchParams.get('token');
  const returnUrl = getSafeReturnUrl(searchParams.get('returnUrl'));

  useEffect(() => {
    setMode(defaultMode);
  }, [defaultMode]);

  useEffect(() => {
    if (!urlVerifyToken) return;
    let cancelled = false;
    setVerifying(true);
    setFormError('');
    apiClient
      .post('/api/v1/auth/verify-email', { token: urlVerifyToken })
      .then(() => {
        if (cancelled) return;
        setVerifiedNotice(true);
        setPendingVerificationEmail(null);
        setMode('login');
        showToast('Email verified! You can sign in now.');
      })
      .catch((err) => {
        if (cancelled) return;
        const parsed = parseAuthError(err);
        setFormError(parsed.message);
      })
      .finally(() => {
        if (!cancelled) setVerifying(false);
      });
    return () => {
      cancelled = true;
    };
  }, [urlVerifyToken, showToast]);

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
    if (submitting || verifying) return;
    setMode(nextMode);
    setPassword('');
    setFieldErrors({});
    setFormError('');
    setIsConflictError(false);
    setPendingVerificationEmail(null);
  };

  const handleVerifyEmail = async (event: FormEvent<HTMLFormElement>) => {
    event.preventDefault();
    const trimmedToken = verificationToken.trim();
    if (!trimmedToken) {
      setFormError('Please enter the verification token from your email.');
      return;
    }
    setVerifying(true);
    setFormError('');
    try {
      await apiClient.post('/api/v1/auth/verify-email', { token: trimmedToken });
      setPendingVerificationEmail(null);
      setVerificationToken('');
      setDevVerificationToken(null);
      setVerifiedNotice(true);
      setMode('login');
      showToast('Email verified! Please sign in.');
    } catch (requestError) {
      const parsed = parseAuthError(requestError);
      setFormError(parsed.message);
    } finally {
      setVerifying(false);
    }
  };

  const handleResendVerification = async () => {
    if (!pendingVerificationEmail || resending) return;
    setResending(true);
    setFormError('');
    try {
      const { data } = await apiClient.post<{
        data: { message: string; devVerificationToken?: string };
      }>('/api/v1/auth/resend-verification', { email: pendingVerificationEmail });
      if (data?.data?.devVerificationToken) {
        setDevVerificationToken(data.data.devVerificationToken);
        setVerificationToken(data.data.devVerificationToken);
      }
      showToast('A new verification email has been sent.');
    } catch (requestError) {
      const parsed = parseAuthError(requestError);
      setFormError(parsed.message);
    } finally {
      setResending(false);
    }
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
      if (mode === 'register') {
        const { data } = await apiClient.post<{
          data: {
            userId: string;
            email: string;
            status: string;
            message: string;
            devVerificationToken?: string;
          };
        }>('/api/v1/auth/register', {
          fullName: normalizedName,
          email: trimmedEmail,
          password,
        });

        const nextEmail = data?.data?.email ?? trimmedEmail;
        const devToken = data?.data?.devVerificationToken ?? null;
        setPendingVerificationEmail(nextEmail);
        setDevVerificationToken(devToken);
        setVerificationToken(devToken ?? '');
        setPassword('');
        showToast('Verification email sent. Please verify your email.');
        return;
      }

      const { data } = await apiClient.post<{
        data: AuthResponse & { refreshToken?: string };
      }>('/api/v1/auth/login', {
        email: trimmedEmail,
        password,
      });

      const session = data.data;
      setSession(session.accessToken, session.user);

      const profile = await apiClient.get<{ user: AuthUser }>('/auth/me', {
        headers: { Authorization: `Bearer ${session.accessToken}` },
      });
      setUser(profile.data.user);
      acknowledgeSessionExpired();

      if (searchParams.has('reason')) {
        searchParams.delete('reason');
        setSearchParams(searchParams, { replace: true });
      }

      showToast('Signed in to FinGuard');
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

            {reasonPasswordChanged && !reasonExpired && (
              <div
                role="status"
                className="flex items-start gap-2.5 rounded-xl border border-success-line bg-success-soft px-3.5 py-3 text-xs leading-relaxed text-success backdrop-blur-md"
              >
                <CheckCircle2 size={16} className="mt-0.5 shrink-0" />
                <span>
                  Your password has been updated. Please sign in with your new password.
                </span>
              </div>
            )}

            {verifiedNotice && (
              <div
                role="status"
                className="flex items-start gap-2.5 rounded-xl border border-success-line bg-success-soft px-3.5 py-3 text-xs leading-relaxed text-success backdrop-blur-md"
              >
                <CheckCircle2 size={16} className="mt-0.5 shrink-0" />
                <span>
                  Your email has been verified. Sign in below to open your wallet.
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

            {pendingVerificationEmail ? (
              <form onSubmit={handleVerifyEmail} className="flex flex-col gap-4 rounded-2xl border border-line-strong bg-bg/55 p-4 backdrop-blur-md">
                <div className="flex items-start gap-3">
                  <MailCheck size={20} className="mt-0.5 shrink-0 text-accent" />
                  <div className="text-xs leading-relaxed text-ink/85">
                    <p className="m-0 font-semibold text-ink">Verify your email address</p>
                    <p className="mt-1 mb-0">
                      We queued a verification email for{' '}
                      <span className="font-medium text-ink">{pendingVerificationEmail}</span>.
                      Open the link in your inbox or paste the token below.
                    </p>
                  </div>
                </div>

                {devVerificationToken && (
                  <p className="m-0 rounded-lg border border-line bg-surface/60 px-3 py-2 text-[11px] text-ink/80">
                    Dev mode token auto-filled (configure SMTP_HOST in .env to send real emails).
                  </p>
                )}

                <div className="flex flex-col gap-1.5">
                  <label htmlFor="verify-token" className="text-[13px] font-medium text-ink/85">
                    Verification Token
                  </label>
                  <input
                    id="verify-token"
                    name="token"
                    type="text"
                    placeholder="Paste verification token"
                    value={verificationToken}
                    onChange={(e) => setVerificationToken(e.target.value)}
                    disabled={verifying}
                    required
                    className="min-h-11 w-full rounded-xl border border-line-strong bg-bg/65 px-3.5 text-sm text-ink placeholder:text-muted outline-none focus:border-accent focus:ring-3 focus:ring-accent-soft"
                  />
                </div>

                {formError && (
                  <p role="alert" className="m-0 text-xs font-medium text-danger">
                    {formError}
                  </p>
                )}

                <button
                  type="submit"
                  disabled={verifying}
                  className="inline-flex min-h-11 w-full items-center justify-center gap-2 rounded-xl bg-action px-4 text-sm font-semibold text-action-ink shadow-md transition-colors hover:bg-action-hover disabled:opacity-60"
                >
                  {verifying ? (
                    <>
                      <Loader2 size={16} className="animate-spin" />
                      <span>Verifying…</span>
                    </>
                  ) : (
                    <span>Verify Email</span>
                  )}
                </button>

                <div className="flex items-center justify-between gap-2 text-xs">
                  <button
                    type="button"
                    onClick={handleResendVerification}
                    disabled={resending}
                    className="font-medium text-accent hover:underline disabled:opacity-60"
                  >
                    {resending ? 'Sending…' : 'Resend verification email'}
                  </button>
                  <button
                    type="button"
                    onClick={() => switchMode('login')}
                    className="text-ink/70 hover:text-ink"
                  >
                    Back to Sign In
                  </button>
                </div>
              </form>
            ) : (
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
            )}
          </main>
        </div>
      </div>

      {/* Bare Theme Toggle Icon in Bottom-Left Corner */}
      <div className="fixed bottom-3 left-3 z-30">
        <ThemeToggleButton bare iconSize={22} />
      </div>
    </div>
  );
}
