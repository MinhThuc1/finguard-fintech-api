import axios from 'axios';
import {
  AlertCircle,
  ArrowLeft,
  ArrowRight,
  CheckCircle2,
  Eye,
  EyeOff,
  Loader2,
  MailCheck,
  RefreshCw,
} from 'lucide-react';
import { AnimatePresence, motion } from 'motion/react';
import { type FormEvent, useEffect, useMemo, useRef, useState } from 'react';
import { useNavigate, useSearchParams } from 'react-router-dom';
import { ThemeToggleButton } from '../components/AppShell';
import { AuthHaloBackground } from '../components/AuthHaloBackground';
import { BrandLockup } from '../components/BrandMark';
import { FG_EASE, FG_SPRING } from '../components/MotionPrimitives';
import BlurText from '../components/react-bits/BlurText';
import ShinyText from '../components/react-bits/ShinyText';
import {
  v1FetchMe,
  v1Login,
  v1Register,
  v1ResendVerification,
  v1VerifyEmail,
} from '../lib/flowguard-api';
import {
  evaluatePasswordStrength,
  toFriendlyErrorMessage,
} from '../lib/flowguard-domain';
import { getSafeReturnUrl } from '../lib/format';
import { useAuthStore } from '../store/auth.store';
import { useUiStore } from '../store/ui.store';

type AuthMode = 'login' | 'register';

type AuthFieldErrors = {
  fullName?: string;
  email?: string;
  password?: string;
  token?: string;
};

export function AuthPage({ defaultMode = 'login' }: { defaultMode?: AuthMode }) {
  const [searchParams, setSearchParams] = useSearchParams();
  const navigate = useNavigate();

  const setTokens = useAuthStore((s) => s.setTokens);
  const setSession = useAuthStore((s) => s.setSession);
  const sessionExpiredFlag = useAuthStore((s) => s.sessionExpired);
  const acknowledgeSessionExpired = useAuthStore((s) => s.acknowledgeSessionExpired);
  const showToast = useUiStore((s) => s.showToast);
  const theme = useUiStore((s) => s.theme);

  const [mode, setMode] = useState<AuthMode>(defaultMode);
  const [fullName, setFullName] = useState('');
  const [email, setEmail] = useState('');
  const [password, setPassword] = useState('');
  const [showPassword, setShowPassword] = useState(false);

  // Inline verification step inside Create Account (or unverified Sign In)
  const [pendingVerificationEmail, setPendingVerificationEmail] = useState<string | null>(null);
  const [emailDelivery, setEmailDelivery] = useState<'smtp' | 'console-dev' | 'smtp-error' | null>(
    null,
  );
  const [verificationToken, setVerificationToken] = useState('');
  const [devTokenHint, setDevTokenHint] = useState<string | null>(null);
  const [autoVerifyingLink, setAutoVerifyingLink] = useState(false);

  const [fieldErrors, setFieldErrors] = useState<AuthFieldErrors>({});
  const [formError, setFormError] = useState('');
  const [formNotice, setFormNotice] = useState('');
  const [isConflictError, setIsConflictError] = useState(false);
  const [submitting, setSubmitting] = useState(false);
  const [resending, setResending] = useState(false);

  const processedUrlTokenRef = useRef<string | null>(null);

  const reasonExpired = searchParams.get('reason') === 'session_expired' || sessionExpiredFlag;
  const reasonPasswordChanged = searchParams.get('reason') === 'password_changed';
  const inviteWorkspace = searchParams.get('inviteWorkspace');
  const inviteToken = searchParams.get('inviteToken');
  const urlVerifyToken = searchParams.get('token')?.trim() ?? '';

  useEffect(() => {
    setMode(defaultMode);
  }, [defaultMode]);

  useEffect(() => {
    if (!urlVerifyToken || processedUrlTokenRef.current === urlVerifyToken) return;
    processedUrlTokenRef.current = urlVerifyToken;

    let cancelled = false;
    setAutoVerifyingLink(true);
    setFormError('');
    setFormNotice('');

    v1VerifyEmail({ token: urlVerifyToken })
      .then((result) => {
        if (cancelled) return;
        setEmail(result.user.email);
        setPendingVerificationEmail(null);
        setVerificationToken('');
        setDevTokenHint(null);
        setMode('login');
        setFormNotice('Email verified. Sign in with your password.');
        showToast('Email verified — you can sign in now');

        const cleaned = new URLSearchParams(searchParams);
        cleaned.delete('token');
        setSearchParams(cleaned, { replace: true });
      })
      .catch((err) => {
        if (cancelled) return;
        setFormError(
          toFriendlyErrorMessage(err, 'This verification link is invalid or has expired.'),
        );
      })
      .finally(() => {
        if (!cancelled) setAutoVerifyingLink(false);
      });

    return () => {
      cancelled = true;
    };
  }, [urlVerifyToken, searchParams, setSearchParams, showToast]);

  const passwordStrength = useMemo(() => evaluatePasswordStrength(password), [password]);

  const switchMode = (nextMode: AuthMode) => {
    if (submitting || autoVerifyingLink) return;
    setMode(nextMode);
    setPendingVerificationEmail(null);
    setPassword('');
    setFieldErrors({});
    setFormError('');
    setFormNotice('');
    setIsConflictError(false);
    if (reasonExpired) {
      acknowledgeSessionExpired();
      const updated = new URLSearchParams(searchParams);
      updated.delete('reason');
      setSearchParams(updated, { replace: true });
    }
  };

  const resolveDestination = () => {
    if (inviteWorkspace && inviteToken) {
      return `/team?inviteWorkspace=${encodeURIComponent(inviteWorkspace)}&inviteToken=${encodeURIComponent(inviteToken)}`;
    }
    return getSafeReturnUrl(searchParams.get('returnUrl'));
  };

  const handleSubmit = async (event: FormEvent) => {
    event.preventDefault();
    setFieldErrors({});
    setFormError('');
    setFormNotice('');
    setIsConflictError(false);

    const cleanEmail = email.trim().toLowerCase();
    const errs: AuthFieldErrors = {};

    if (mode === 'register' && fullName.trim().length < 2) {
      errs.fullName = 'At least 2 characters';
    }
    if (!cleanEmail || !cleanEmail.includes('@')) {
      errs.email = 'Enter a valid email';
    }
    if (mode === 'register' ? !passwordStrength.meetsConstraints : !password) {
      errs.password =
        mode === 'register'
          ? 'Use 8+ chars with uppercase, lowercase, number, and symbol'
          : 'Enter your password';
    }

    if (Object.keys(errs).length > 0) {
      setFieldErrors(errs);
      return;
    }

    setSubmitting(true);
    try {
      if (mode === 'login') {
        const loginPayload = await v1Login({ email: cleanEmail, password });
        setTokens(loginPayload.accessToken, loginPayload.refreshToken);
        const profile = await v1FetchMe();
        setSession(loginPayload.accessToken, loginPayload.refreshToken, profile);
        acknowledgeSessionExpired();
        showToast(`Welcome back, ${profile.fullName}`);
        navigate(resolveDestination(), { replace: true });
        return;
      }

      const registered = await v1Register({
        fullName: fullName.trim(),
        email: cleanEmail,
        password,
      });
      const delivery = registered.emailDelivery ?? null;
      setEmail(registered.email);
      setEmailDelivery(delivery);
      setDevTokenHint(registered.devVerificationToken ?? null);
      setVerificationToken(delivery === 'smtp' ? '' : (registered.devVerificationToken ?? ''));
      setPendingVerificationEmail(registered.email);
      showToast(
        delivery === 'smtp'
          ? 'Verification email sent'
          : 'Account created — verify your email',
      );
    } catch (err) {
      const errData = axios.isAxiosError(err)
        ? (err.response?.data as { errorCode?: string; code?: string; message?: string } | undefined)
        : undefined;
      const status = axios.isAxiosError(err) ? err.response?.status : undefined;
      const code = errData?.errorCode ?? errData?.code;
      const isPending =
        code === 'ACCOUNT_NOT_ACTIVE' ||
        (typeof errData?.message === 'string' &&
          errData.message.toLowerCase().includes('pending'));

      if (isPending) {
        setPendingVerificationEmail(cleanEmail);
        setEmailDelivery(null);
      } else if (status === 409) {
        setFieldErrors({ email: 'Email already registered.' });
        setIsConflictError(true);
      } else {
        setFormError(
          toFriendlyErrorMessage(err, 'Something went wrong. Please try again.'),
        );
      }
    } finally {
      setSubmitting(false);
    }
  };

  const handleVerifySubmit = async (event: FormEvent) => {
    event.preventDefault();
    setFieldErrors({});
    setFormError('');
    setFormNotice('');

    const cleanToken = verificationToken.trim();
    if (cleanToken.length < 16) {
      setFieldErrors({ token: 'Enter the full verification code' });
      return;
    }

    setSubmitting(true);
    try {
      const result = await v1VerifyEmail({ token: cleanToken });
      setEmail(result.user.email);
      setPendingVerificationEmail(null);
      setVerificationToken('');
      setDevTokenHint(null);
      setEmailDelivery(null);
      setMode('login');
      setFormNotice('Email verified. Sign in with your password.');
      showToast('Email verified — you can sign in now');
    } catch (err) {
      setFormError(
        toFriendlyErrorMessage(err, 'Verification code is invalid or expired.'),
      );
    } finally {
      setSubmitting(false);
    }
  };

  const handleResendVerification = async () => {
    const targetEmail = (pendingVerificationEmail ?? email).trim().toLowerCase();
    if (!targetEmail || !targetEmail.includes('@')) return;

    setResending(true);
    setFormError('');
    try {
      const res = await v1ResendVerification({ email: targetEmail });
      if (res.devVerificationToken) {
        setDevTokenHint(res.devVerificationToken);
        if (emailDelivery !== 'smtp') {
          setVerificationToken(res.devVerificationToken);
        }
      }
      setFormNotice(`Fresh verification email sent to ${targetEmail}.`);
      showToast('Verification email resent');
    } catch (err) {
      setFormError(toFriendlyErrorMessage(err, 'Could not resend verification right now.'));
    } finally {
      setResending(false);
    }
  };

  return (
    <div className="relative flex min-h-[100svh] flex-col overflow-hidden bg-bg">
      {/* Full-Bleed Continuous ShaderGradient */}
      <AuthHaloBackground theme={theme} />

      <a
        href="#auth-heading"
        className="fixed top-3 left-3 z-50 -translate-y-40 rounded-lg bg-action px-3.5 py-2.5 text-sm font-semibold text-action-ink transition-transform focus:translate-y-0"
      >
        Skip to authentication form
      </a>

      {/* Unified Equal-Edge Container */}
      <div className="relative z-10 mx-auto flex w-full max-w-[1060px] flex-1 flex-col px-5 py-6 sm:px-10 sm:py-8">
        <header className="flex items-center justify-between gap-4">
          <BrandLockup layout="horizontal" size="md" animation="intro" />
        </header>

        {/* Centered Two-Column Composition with Hairline Seam */}
        <div className="my-auto grid grid-cols-1 items-center py-8 min-[900px]:grid-cols-[minmax(0,1.08fr)_1px_minmax(360px,400px)] min-[900px]:gap-10 lg:gap-14">
          {/* Left Minimal Statement (Desktop >= 900px) */}
          <aside
            aria-label="FlowGuard overview"
            className="hidden min-w-0 flex-col justify-center min-[900px]:flex"
          >
            <div className="tabular-mono mb-4 inline-flex items-center gap-2 text-xs tracking-[0.06em] text-accent uppercase">
              <span className="h-2 w-2 rounded-[2px] bg-accent" aria-hidden="true" />
              <ShinyText
                text="Merchant Finance Workspace"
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
                text="Collect, verify, and track payments in one place."
                trigger="load"
                animateBy="words"
                direction="top"
                delay={45}
                blur={5}
                distance={14}
                stepDuration={0.32}
              />
            </h1>
            <p className="m-0 max-w-[42ch] text-base leading-relaxed text-ink/80">
              Manage your workspace, team permissions, and SePay checkout links with Sandbox and
              Live kept cleanly apart.
            </p>
          </aside>

          {/* Whisper-Thin Gradient Hairline Divider */}
          <div
            aria-hidden="true"
            className="hidden h-72 w-px bg-gradient-to-b from-transparent via-line-strong to-transparent min-[900px]:block"
          />

          {/* Right Floating Auth Form — Zero Box Background */}
          <main className="mx-auto flex w-full max-w-[400px] min-w-0 flex-col gap-5 min-[900px]:mx-0">
            <div>
              <h2
                id="auth-heading"
                className="m-0 text-2xl font-semibold tracking-[-0.025em] text-ink"
              >
                {pendingVerificationEmail
                  ? 'Verify your email'
                  : mode === 'login'
                    ? 'Welcome back'
                    : 'Create your account'}
              </h2>
              <p className="mt-1.5 text-sm text-ink/75">
                {pendingVerificationEmail
                  ? emailDelivery === 'smtp'
                    ? `Enter the code sent to ${pendingVerificationEmail} or open the email link.`
                    : `Verify ${pendingVerificationEmail} to activate your account.`
                  : mode === 'login'
                    ? 'Sign in with your email and password.'
                    : 'Enter your details to get started.'}
              </p>
            </div>

            {reasonExpired && (
              <div
                role="alert"
                className="flex items-start gap-2.5 rounded-xl border border-warning-line bg-warning-soft px-3.5 py-3 text-xs leading-relaxed backdrop-blur-md"
                style={{ color: 'var(--warning-ink)' }}
              >
                <AlertCircle size={16} className="mt-0.5 shrink-0 text-warning" />
                <span>Your session expired. Please sign in again.</span>
              </div>
            )}

            {reasonPasswordChanged && !reasonExpired && (
              <div
                role="status"
                className="flex items-start gap-2.5 rounded-xl border border-success-line bg-success-soft px-3.5 py-3 text-xs leading-relaxed text-success backdrop-blur-md"
              >
                <CheckCircle2 size={16} className="mt-0.5 shrink-0" />
                <span>Your password has been updated. Sign in with your new password.</span>
              </div>
            )}

            {inviteWorkspace && inviteToken && (
              <div className="flex items-start gap-2.5 rounded-xl border border-accent-line bg-accent-soft px-3.5 py-3 text-xs leading-relaxed text-ink backdrop-blur-md">
                <MailCheck size={16} className="mt-0.5 shrink-0 text-accent" />
                <span>Sign in to accept your workspace invitation.</span>
              </div>
            )}

            {autoVerifyingLink && (
              <div className="flex items-center gap-2.5 rounded-xl border border-line-strong bg-bg/55 px-3.5 py-3 text-xs text-ink backdrop-blur-md">
                <Loader2 size={15} className="animate-spin text-accent" />
                <span>Verifying your email link…</span>
              </div>
            )}

            {formNotice && (
              <div
                role="status"
                className="flex items-start gap-2.5 rounded-xl border border-success-line bg-success-soft px-3.5 py-3 text-xs leading-relaxed text-success backdrop-blur-md"
              >
                <CheckCircle2 size={15} className="mt-0.5 shrink-0" />
                <span>{formNotice}</span>
              </div>
            )}

            {/* 2-Tab Frosted Segmented Switch */}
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
                    disabled={submitting || autoVerifyingLink}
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

            <AnimatePresence mode="wait" initial={false}>
              {pendingVerificationEmail ? (
                <motion.form
                  key="verify-inline"
                  initial={{ opacity: 0, x: 14 }}
                  animate={{ opacity: 1, x: 0 }}
                  exit={{ opacity: 0, x: -12 }}
                  transition={{ duration: 0.22, ease: FG_EASE }}
                  onSubmit={handleVerifySubmit}
                  noValidate
                  className="flex flex-col gap-4"
                >
                  {devTokenHint && (
                    <div className="rounded-xl border border-accent-line bg-bg/55 px-3.5 py-2.5 text-xs backdrop-blur-md">
                      <div className="flex items-center justify-between gap-2">
                        <span className="font-medium text-accent">Test code</span>
                        <button
                          type="button"
                          onClick={() => {
                            setVerificationToken(devTokenHint);
                            if (fieldErrors.token) {
                              setFieldErrors((p) => ({ ...p, token: undefined }));
                            }
                            if (formError) setFormError('');
                          }}
                          className="font-semibold text-accent underline"
                        >
                          Fill
                        </button>
                      </div>
                      <p className="tabular-mono mt-1 break-all text-[11px] text-ink/75">
                        {devTokenHint}
                      </p>
                    </div>
                  )}

                  <div className="flex flex-col gap-1.5">
                    <div className="flex items-baseline justify-between gap-2">
                      <label htmlFor="auth-verify-token" className="text-[13px] font-medium text-ink/85">
                        Verification code
                      </label>
                      {fieldErrors.token && (
                        <span role="alert" className="text-right text-xs font-medium text-danger">
                          {fieldErrors.token}
                        </span>
                      )}
                    </div>
                    <input
                      id="auth-verify-token"
                      type="text"
                      placeholder="Paste verification code"
                      value={verificationToken}
                      aria-invalid={Boolean(fieldErrors.token)}
                      onFocus={() => {
                        if (fieldErrors.token) {
                          setFieldErrors((p) => ({ ...p, token: undefined }));
                        }
                        if (formError) setFormError('');
                      }}
                      onChange={(e) => {
                        setVerificationToken(e.target.value);
                        if (fieldErrors.token) {
                          setFieldErrors((p) => ({ ...p, token: undefined }));
                        }
                        if (formError) setFormError('');
                      }}
                      disabled={submitting}
                      className={`tabular-mono min-h-11 w-full rounded-xl border bg-bg/55 px-3.5 text-xs text-ink placeholder:text-muted backdrop-blur-md transition outline-none focus:bg-bg/80 focus:ring-3 ${
                        fieldErrors.token
                          ? 'border-danger focus:border-danger focus:ring-danger-soft'
                          : 'border-line-strong hover:border-ink/40 focus:border-accent focus:ring-accent-soft'
                      }`}
                    />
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
                        <span>Verifying…</span>
                      </>
                    ) : (
                      <>
                        <span>Verify Email</span>
                        <ArrowRight
                          size={16}
                          className="transition-transform duration-150 group-hover:translate-x-0.5"
                        />
                      </>
                    )}
                  </motion.button>

                  <div className="flex items-center justify-between gap-2 pt-0.5 text-xs">
                    <button
                      type="button"
                      onClick={() => {
                        setPendingVerificationEmail(null);
                        setFormError('');
                      }}
                      className="inline-flex items-center gap-1.5 font-medium text-ink/75 transition hover:text-ink"
                    >
                      <ArrowLeft size={14} />
                      <span>Back</span>
                    </button>

                    <button
                      type="button"
                      onClick={handleResendVerification}
                      disabled={resending}
                      className="inline-flex items-center gap-1.5 font-medium text-accent transition hover:underline disabled:opacity-60"
                    >
                      <RefreshCw size={13} className={resending ? 'animate-spin' : ''} />
                      <span>{resending ? 'Sending…' : 'Resend code'}</span>
                    </button>
                  </div>
                </motion.form>
              ) : (
                <motion.form
                  key="credentials-form"
                  initial={{ opacity: 0, x: -12 }}
                  animate={{ opacity: 1, x: 0 }}
                  exit={{ opacity: 0, x: 14 }}
                  transition={{ duration: 0.2, ease: FG_EASE }}
                  onSubmit={handleSubmit}
                  noValidate
                  className="flex flex-col gap-4"
                >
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
                            <label
                              htmlFor="auth-fullname"
                              className="text-[13px] font-medium text-ink/85"
                            >
                              Full Name
                            </label>
                            {fieldErrors.fullName && (
                              <span
                                role="alert"
                                className="text-right text-xs font-medium text-danger"
                              >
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
                            onFocus={() => {
                              if (fieldErrors.fullName) {
                                setFieldErrors((p) => ({ ...p, fullName: undefined }));
                              }
                              if (formError) setFormError('');
                            }}
                            onChange={(e) => {
                              setFullName(e.target.value);
                              if (fieldErrors.fullName) {
                                setFieldErrors((p) => ({ ...p, fullName: undefined }));
                              }
                              if (formError) setFormError('');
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
                      placeholder="you@company.example"
                      value={email}
                      aria-invalid={Boolean(fieldErrors.email)}
                      onFocus={() => {
                        if (fieldErrors.email) {
                          setFieldErrors((p) => ({ ...p, email: undefined }));
                          setIsConflictError(false);
                        }
                        if (formError) setFormError('');
                      }}
                      onChange={(e) => {
                        setEmail(e.target.value);
                        if (fieldErrors.email) {
                          setFieldErrors((p) => ({ ...p, email: undefined }));
                          setIsConflictError(false);
                        }
                        if (formError) setFormError('');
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
                      <label
                        htmlFor="auth-password"
                        className="text-[13px] font-medium text-ink/85"
                      >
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
                        onFocus={() => {
                          if (fieldErrors.password) {
                            setFieldErrors((p) => ({ ...p, password: undefined }));
                          }
                          if (formError) setFormError('');
                        }}
                        onChange={(e) => {
                          setPassword(e.target.value);
                          if (fieldErrors.password) {
                            setFieldErrors((p) => ({ ...p, password: undefined }));
                          }
                          if (formError) setFormError('');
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
                </motion.form>
              )}
            </AnimatePresence>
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
