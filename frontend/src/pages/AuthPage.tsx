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
import { type FormEvent, useEffect, useRef, useState } from 'react';
import { useNavigate, useSearchParams } from 'react-router-dom';
import { ThemeToggleButton } from '../components/AppShell';
import { AuthHaloBackground } from '../components/AuthHaloBackground';
import { BrandLockup } from '../components/BrandMark';
import { FG_EASE, FG_SPRING } from '../components/MotionPrimitives';
import BlurText from '../components/react-bits/BlurText';
import {
  v1FetchMe,
  v1Login,
  v1Register,
  v1ResendVerification,
  v1VerifyEmail,
} from '../lib/flowguard-api';
import { toFriendlyErrorMessage } from '../lib/flowguard-domain';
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

  // Inline Step 2 verification state (appears inside Create Account or unverified Sign In)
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
  const [submitting, setSubmitting] = useState(false);
  const [resending, setResending] = useState(false);

  const processedUrlTokenRef = useRef<string | null>(null);

  const reasonExpired = searchParams.get('reason') === 'session_expired' || sessionExpiredFlag;
  const inviteWorkspace = searchParams.get('inviteWorkspace');
  const inviteToken = searchParams.get('inviteToken');
  const urlVerifyToken = searchParams.get('token')?.trim() ?? '';

  useEffect(() => {
    setMode(defaultMode);
    setFieldErrors({});
    setFormError('');
  }, [defaultMode]);

  // Handle direct email verification links (/verify-email?token=...) once without StrictMode double-consume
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
        setFormNotice('Email verified. Sign in with your password to open your FlowGuard workspace.');
        showToast('Email verified — you can sign in now');

        const cleaned = new URLSearchParams(searchParams);
        cleaned.delete('token');
        setSearchParams(cleaned, { replace: true });
      })
      .catch((err) => {
        if (cancelled) return;
        setFormError(
          toFriendlyErrorMessage(
            err,
            'This verification link is invalid or has expired. Request a new code below.',
          ),
        );
      })
      .finally(() => {
        if (!cancelled) setAutoVerifyingLink(false);
      });

    return () => {
      cancelled = true;
    };
  }, [urlVerifyToken, searchParams, setSearchParams, showToast]);

  const switchMode = (next: AuthMode) => {
    if (submitting || autoVerifyingLink) return;
    setMode(next);
    setPendingVerificationEmail(null);
    setFieldErrors({});
    setFormError('');
    setFormNotice('');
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

  const handleLoginSubmit = async (event: FormEvent) => {
    event.preventDefault();
    setFieldErrors({});
    setFormError('');
    setFormNotice('');

    const cleanEmail = email.trim().toLowerCase();
    const errs: AuthFieldErrors = {};
    if (!cleanEmail || !cleanEmail.includes('@')) {
      errs.email = 'Enter a valid email address.';
    }
    if (!password) {
      errs.password = 'Enter your password.';
    }
    if (Object.keys(errs).length > 0) {
      setFieldErrors(errs);
      return;
    }

    setSubmitting(true);
    try {
      const loginPayload = await v1Login({ email: cleanEmail, password });
      setTokens(loginPayload.accessToken, loginPayload.refreshToken);
      const profile = await v1FetchMe();
      setSession(loginPayload.accessToken, loginPayload.refreshToken, profile);
      showToast(`Welcome back, ${profile.fullName}`);
      navigate(resolveDestination(), { replace: true });
    } catch (err) {
      const errData = axios.isAxiosError(err)
        ? (err.response?.data as { errorCode?: string; code?: string; message?: string } | undefined)
        : undefined;
      const code = errData?.errorCode ?? errData?.code;
      const isPending =
        code === 'ACCOUNT_NOT_ACTIVE' ||
        (typeof errData?.message === 'string' &&
          errData.message.toLowerCase().includes('pending'));

      if (isPending) {
        setPendingVerificationEmail(cleanEmail);
        setEmailDelivery(null);
        setFormNotice(
          'Your email address is not verified yet. Enter the code from your inbox or send a fresh verification email.',
        );
      } else {
        setFormError(
          toFriendlyErrorMessage(err, 'Could not sign you in right now. Please try again.'),
        );
      }
    } finally {
      setSubmitting(false);
    }
  };

  const handleRegisterSubmit = async (event: FormEvent) => {
    event.preventDefault();
    setFieldErrors({});
    setFormError('');
    setFormNotice('');

    const cleanName = fullName.trim();
    const cleanEmail = email.trim().toLowerCase();
    const errs: AuthFieldErrors = {};

    if (cleanName.length < 2) {
      errs.fullName = 'Enter your full name (at least 2 characters).';
    }
    if (!cleanEmail || !cleanEmail.includes('@')) {
      errs.email = 'Enter a valid work or personal email address.';
    }
    if (password.length < 8) {
      errs.password = 'Use at least 8 characters for your password.';
    }
    if (Object.keys(errs).length > 0) {
      setFieldErrors(errs);
      return;
    }

    setSubmitting(true);
    try {
      const registered = await v1Register({
        fullName: cleanName,
        email: cleanEmail,
        password,
      });
      const delivery = registered.emailDelivery ?? null;
      setEmail(registered.email);
      setEmailDelivery(delivery);
      setDevTokenHint(registered.devVerificationToken ?? null);
      setVerificationToken(delivery === 'smtp' ? '' : (registered.devVerificationToken ?? ''));
      setPendingVerificationEmail(registered.email);
      setFormNotice(
        delivery === 'smtp'
          ? `We sent a verification link and code to ${registered.email}.`
          : 'Your account is created. Verify your email below to activate sign-in.',
      );
      showToast(
        delivery === 'smtp'
          ? 'Verification email sent — check your inbox'
          : 'Account created — verify your email to continue',
      );
    } catch (err) {
      setFormError(
        toFriendlyErrorMessage(err, 'Could not create your account right now. Please try again.'),
      );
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
      setFieldErrors({ token: 'Paste the full verification code from your email.' });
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
      setFormNotice('Email verified. Sign in with your password to open your FlowGuard workspace.');
      showToast('Email verified — you can sign in now');
    } catch (err) {
      setFormError(
        toFriendlyErrorMessage(
          err,
          'Verification code could not be accepted. Try requesting a new code.',
        ),
      );
    } finally {
      setSubmitting(false);
    }
  };

  const handleResendVerification = async () => {
    const targetEmail = (pendingVerificationEmail ?? email).trim().toLowerCase();
    if (!targetEmail || !targetEmail.includes('@')) {
      setFormError('Enter your email address first so we know where to send a new code.');
      return;
    }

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
      setFormNotice(`A fresh verification email has been sent to ${targetEmail}.`);
      showToast('Fresh verification email sent');
    } catch (err) {
      setFormError(toFriendlyErrorMessage(err, 'Could not resend verification right now.'));
    } finally {
      setResending(false);
    }
  };

  return (
    <div className="relative min-h-[100svh] overflow-x-clip bg-bg text-ink">
      <div className="mx-auto grid min-h-[100svh] w-full max-w-[1320px] grid-cols-1 lg:grid-cols-12">
        {/* Left Editorial Hero (7 cols on desktop; below form on mobile) */}
        <section className="relative order-2 flex flex-col justify-between overflow-hidden border-t border-line bg-surface px-6 py-10 lg:order-1 lg:col-span-7 lg:border-t-0 lg:border-r lg:px-12 lg:py-12">
          <div className="pointer-events-none absolute inset-0 opacity-60">
            <AuthHaloBackground theme={theme} />
          </div>

          <div className="relative z-10 flex items-center justify-between gap-4">
            <BrandLockup size="md" animation="intro" tagline="Merchant Financial Operations" />
            <div className="lg:hidden">
              <ThemeToggleButton />
            </div>
          </div>

          <div className="relative z-10 my-10 max-w-xl">
            <p className="tabular-mono text-[11px] font-medium tracking-[0.14em] text-accent uppercase">
              FlowGuard Finance · SePay Connected
            </p>
            <h1 className="mt-3 text-3xl leading-[1.12] font-semibold tracking-[-0.03em] text-ink sm:text-4xl lg:text-[42px]">
              <BlurText
                text="One workspace from customer payment to confirmed record."
                delay={30}
                animateBy="words"
                direction="bottom"
              />
            </h1>
            <p className="mt-4 max-w-lg text-sm leading-relaxed text-muted sm:text-base">
              Manage merchant workspaces, role-based team access, verified SePay service
              connections, and hosted checkout links — with Sandbox and Live worlds strictly
              separated.
            </p>

            <div className="mt-8 grid grid-cols-1 gap-3 sm:grid-cols-3">
              <div className="rounded-md border border-line bg-bg/80 p-4 backdrop-blur-xs">
                <div className="text-[11px] font-medium tracking-[0.06em] text-muted-subtle uppercase">
                  Workspaces &amp; Roles
                </div>
                <div className="mt-1.5 text-sm font-semibold text-ink">
                  Owner, Finance, Cashier, Auditor
                </div>
                <p className="mt-1 text-xs leading-relaxed text-muted">
                  Invite teammates with least-privilege roles and protected ownership.
                </p>
              </div>
              <div className="rounded-md border border-line bg-bg/80 p-4 backdrop-blur-xs">
                <div className="text-[11px] font-medium tracking-[0.06em] text-muted-subtle uppercase">
                  Honest Connections
                </div>
                <div className="mt-1.5 text-sm font-semibold text-ink">
                  Verified SePay Capabilities
                </div>
                <p className="mt-1 text-xs leading-relaxed text-muted">
                  See exactly which services are active, pending verification, or unavailable.
                </p>
              </div>
              <div className="rounded-md border border-line bg-bg/80 p-4 backdrop-blur-xs">
                <div className="text-[11px] font-medium tracking-[0.06em] text-muted-subtle uppercase">
                  Hosted Checkout
                </div>
                <div className="mt-1.5 text-sm font-semibold text-ink">
                  Expiring Customer Links
                </div>
                <p className="mt-1 text-xs leading-relaxed text-muted">
                  Status updates only after direct server confirmation from SePay.
                </p>
              </div>
            </div>
          </div>

          <div className="relative z-10 flex flex-wrap items-center justify-between gap-2 border-t border-line pt-5 text-xs text-muted">
            <span>Direct settlement to your authorized receiving bank account</span>
            <span className="tabular-mono text-muted-subtle">VND · Sandbox / Live Isolated</span>
          </div>
        </section>

        {/* Right Form Column (5 cols on desktop; first on mobile) */}
        <section className="order-1 flex flex-col justify-center px-6 py-8 lg:order-2 lg:col-span-5 lg:px-12 lg:py-12">
          <div className="mx-auto w-full max-w-[420px]">
            <div className="mb-8 flex items-center justify-between gap-4">
              <div className="lg:hidden">
                <BrandLockup size="sm" animation="none" />
              </div>
              <div className="ml-auto hidden lg:block">
                <ThemeToggleButton showLabel />
              </div>
            </div>

            {/* Session expired banner */}
            <AnimatePresence>
              {reasonExpired && (
                <motion.div
                  initial={{ opacity: 0, y: -6 }}
                  animate={{ opacity: 1, y: 0 }}
                  exit={{ opacity: 0 }}
                  className="mb-5 flex items-start gap-2.5 rounded-md border border-warning-line bg-warning-soft px-3.5 py-3 text-xs text-warning"
                >
                  <AlertCircle size={16} className="mt-0.5 shrink-0" />
                  <span>Your session expired. Sign in again to continue working safely.</span>
                </motion.div>
              )}
            </AnimatePresence>

            {/* Invite handoff banner */}
            {inviteWorkspace && inviteToken && (
              <div className="mb-5 flex items-start gap-2.5 rounded-md border border-accent-line bg-accent-soft px-3.5 py-3 text-xs text-ink">
                <MailCheck size={16} className="mt-0.5 shrink-0 text-accent" />
                <span>
                  Sign in with the invited email address to accept your pending workspace
                  invitation.
                </span>
              </div>
            )}

            {/* 2-Tab Switcher (Sign in / Create account) — verification is Step 2 inline, never a separate tab */}
            <div
              role="tablist"
              aria-label="Account access mode"
              className="mb-6 grid grid-cols-2 gap-1 rounded-md border border-line bg-surface p-1"
            >
              {(
                [
                  { id: 'login', label: 'Sign in' },
                  { id: 'register', label: 'Create account' },
                ] as const
              ).map((tab) => {
                const active = mode === tab.id;
                return (
                  <button
                    key={tab.id}
                    type="button"
                    role="tab"
                    aria-selected={active}
                    onClick={() => switchMode(tab.id)}
                    className={`rounded py-2 text-xs font-medium transition-colors ${
                      active ? 'bg-surface-2 text-ink' : 'text-muted hover:text-ink'
                    }`}
                  >
                    {tab.label}
                  </button>
                );
              })}
            </div>

            {autoVerifyingLink && (
              <div className="mb-4 flex items-center gap-2.5 rounded-md border border-line bg-surface px-3.5 py-3 text-xs text-muted">
                <Loader2 size={15} className="animate-spin text-accent" />
                <span>Verifying your email link…</span>
              </div>
            )}

            {formNotice && (
              <div
                role="status"
                className="mb-4 flex items-start gap-2.5 rounded-md border border-success-line bg-success-soft px-3.5 py-3 text-xs text-success"
              >
                <CheckCircle2 size={15} className="mt-0.5 shrink-0" />
                <span>{formNotice}</span>
              </div>
            )}

            {formError && (
              <div
                role="alert"
                className="mb-4 flex items-start gap-2.5 rounded-md border border-danger-line bg-danger-soft px-3.5 py-3 text-xs text-danger"
              >
                <AlertCircle size={15} className="mt-0.5 shrink-0" />
                <span>{formError}</span>
              </div>
            )}

            <AnimatePresence mode="wait" initial={false}>
              {pendingVerificationEmail ? (
                <motion.form
                  key="inline-verify-step"
                  initial={{ opacity: 0, x: 14 }}
                  animate={{ opacity: 1, x: 0 }}
                  exit={{ opacity: 0, x: -12 }}
                  transition={{ duration: 0.22, ease: FG_EASE }}
                  onSubmit={handleVerifySubmit}
                  className="space-y-4"
                  noValidate
                >
                  <div>
                    <p className="tabular-mono text-[10px] font-medium tracking-[0.12em] text-accent uppercase">
                      {mode === 'register' ? 'Step 2 of 2 · Confirm email' : 'Email verification required'}
                    </p>
                    <h2 className="mt-1 text-xl font-semibold tracking-tight text-ink">
                      Check your email
                    </h2>
                    <p className="mt-1 text-xs leading-relaxed text-muted">
                      {emailDelivery === 'smtp'
                        ? `Open the verification link we sent to ${pendingVerificationEmail}, or paste the verification code below.`
                        : `Verify ${pendingVerificationEmail} using the single-use code below to activate your account.`}
                    </p>
                  </div>

                  {devTokenHint && (
                    <div className="rounded-md border border-accent-line bg-accent-soft p-3 text-xs text-ink">
                      <div className="flex items-center justify-between gap-2">
                        <span className="font-medium text-accent">Test verification code</span>
                        <button
                          type="button"
                          onClick={() => setVerificationToken(devTokenHint)}
                          className="font-semibold text-accent underline underline-offset-2"
                        >
                          Fill code
                        </button>
                      </div>
                      <p className="tabular-mono mt-1.5 break-all text-[11px] text-muted">
                        {devTokenHint}
                      </p>
                    </div>
                  )}

                  <div>
                    <label
                      htmlFor="verify-token"
                      className="mb-1.5 block text-xs font-medium text-ink"
                    >
                      Verification code
                    </label>
                    <input
                      id="verify-token"
                      type="text"
                      value={verificationToken}
                      onChange={(e) => setVerificationToken(e.target.value)}
                      placeholder="Paste verification code from your email"
                      className="tabular-mono w-full rounded-md border border-line bg-[var(--input-bg)] px-3.5 py-2.5 text-xs text-ink placeholder:text-muted-subtle focus:border-accent focus:outline-none"
                    />
                    {fieldErrors.token && (
                      <p className="mt-1 text-xs text-danger">{fieldErrors.token}</p>
                    )}
                  </div>

                  <motion.button
                    type="submit"
                    disabled={submitting}
                    whileTap={{ scale: 0.99 }}
                    transition={FG_SPRING}
                    className="inline-flex w-full items-center justify-center gap-2 rounded-md bg-action px-4 py-2.5 text-sm font-semibold text-action-ink transition-colors hover:bg-action-hover disabled:opacity-60"
                  >
                    {submitting ? (
                      <>
                        <Loader2 size={16} className="animate-spin" />
                        <span>Verifying email…</span>
                      </>
                    ) : (
                      <>
                        <span>Verify email</span>
                        <ArrowRight size={16} />
                      </>
                    )}
                  </motion.button>

                  <div className="flex flex-col gap-2 pt-1">
                    <button
                      type="button"
                      onClick={handleResendVerification}
                      disabled={resending}
                      className="inline-flex w-full items-center justify-center gap-2 rounded-md border border-line bg-surface px-4 py-2 text-xs font-medium text-muted transition-colors hover:border-line-strong hover:text-ink disabled:opacity-60"
                    >
                      <RefreshCw size={14} className={resending ? 'animate-spin' : ''} />
                      <span>
                        {resending ? 'Sending fresh email…' : 'Resend verification email'}
                      </span>
                    </button>

                    <button
                      type="button"
                      onClick={() => {
                        setPendingVerificationEmail(null);
                        setFormError('');
                        setFormNotice('');
                      }}
                      className="inline-flex w-full items-center justify-center gap-1.5 py-1.5 text-xs font-medium text-muted transition-colors hover:text-ink"
                    >
                      <ArrowLeft size={13} />
                      <span>
                        {mode === 'register' ? 'Back to account details' : 'Back to sign in'}
                      </span>
                    </button>
                  </div>
                </motion.form>
              ) : mode === 'login' ? (
                <motion.form
                  key="login-form"
                  initial={{ opacity: 0, y: 8 }}
                  animate={{ opacity: 1, y: 0 }}
                  exit={{ opacity: 0, y: -6 }}
                  transition={{ duration: 0.2, ease: FG_EASE }}
                  onSubmit={handleLoginSubmit}
                  className="space-y-4"
                  noValidate
                >
                  <div>
                    <h2 className="text-xl font-semibold tracking-tight text-ink">
                      Sign in to FlowGuard
                    </h2>
                    <p className="mt-1 text-xs text-muted">
                      Access your merchant workspaces and payment collections.
                    </p>
                  </div>

                  <div>
                    <label
                      htmlFor="login-email"
                      className="mb-1.5 block text-xs font-medium text-ink"
                    >
                      Email address
                    </label>
                    <input
                      id="login-email"
                      type="email"
                      autoComplete="email"
                      value={email}
                      onChange={(e) => setEmail(e.target.value)}
                      placeholder="owner@company.example"
                      className="w-full rounded-md border border-line bg-[var(--input-bg)] px-3.5 py-2.5 text-sm text-ink transition-colors placeholder:text-muted-subtle focus:border-accent focus:outline-none"
                    />
                    {fieldErrors.email && (
                      <p className="mt-1 text-xs text-danger">{fieldErrors.email}</p>
                    )}
                  </div>

                  <div>
                    <label
                      htmlFor="login-password"
                      className="mb-1.5 block text-xs font-medium text-ink"
                    >
                      Password
                    </label>
                    <div className="relative">
                      <input
                        id="login-password"
                        type={showPassword ? 'text' : 'password'}
                        autoComplete="current-password"
                        value={password}
                        onChange={(e) => setPassword(e.target.value)}
                        placeholder="Enter your password"
                        className="w-full rounded-md border border-line bg-[var(--input-bg)] py-2.5 pr-10 pl-3.5 text-sm text-ink transition-colors placeholder:text-muted-subtle focus:border-accent focus:outline-none"
                      />
                      <button
                        type="button"
                        onClick={() => setShowPassword((v) => !v)}
                        aria-label={showPassword ? 'Hide password' : 'Show password'}
                        className="absolute top-1/2 right-3 -translate-y-1/2 text-muted transition-colors hover:text-ink"
                      >
                        {showPassword ? <EyeOff size={16} /> : <Eye size={16} />}
                      </button>
                    </div>
                    {fieldErrors.password && (
                      <p className="mt-1 text-xs text-danger">{fieldErrors.password}</p>
                    )}
                  </div>

                  <motion.button
                    type="submit"
                    disabled={submitting}
                    whileTap={{ scale: 0.99 }}
                    transition={FG_SPRING}
                    className="inline-flex w-full items-center justify-center gap-2 rounded-md bg-action px-4 py-2.5 text-sm font-semibold text-action-ink transition-colors hover:bg-action-hover disabled:opacity-60"
                  >
                    {submitting ? (
                      <>
                        <Loader2 size={16} className="animate-spin" />
                        <span>Signing in…</span>
                      </>
                    ) : (
                      <>
                        <span>Sign in</span>
                        <ArrowRight size={16} />
                      </>
                    )}
                  </motion.button>
                </motion.form>
              ) : (
                <motion.form
                  key="register-form"
                  initial={{ opacity: 0, y: 8 }}
                  animate={{ opacity: 1, y: 0 }}
                  exit={{ opacity: 0, y: -6 }}
                  transition={{ duration: 0.2, ease: FG_EASE }}
                  onSubmit={handleRegisterSubmit}
                  className="space-y-4"
                  noValidate
                >
                  <div>
                    <p className="tabular-mono text-[10px] font-medium tracking-[0.12em] text-muted-subtle uppercase">
                      Step 1 of 2 · Account details
                    </p>
                    <h2 className="mt-1 text-xl font-semibold tracking-tight text-ink">
                      Create your account
                    </h2>
                    <p className="mt-1 text-xs text-muted">
                      Next, we’ll verify your email before opening your merchant workspace.
                    </p>
                  </div>

                  <div>
                    <label
                      htmlFor="register-name"
                      className="mb-1.5 block text-xs font-medium text-ink"
                    >
                      Full name
                    </label>
                    <input
                      id="register-name"
                      type="text"
                      autoComplete="name"
                      value={fullName}
                      onChange={(e) => setFullName(e.target.value)}
                      placeholder="Minh Nguyen"
                      className="w-full rounded-md border border-line bg-[var(--input-bg)] px-3.5 py-2.5 text-sm text-ink transition-colors placeholder:text-muted-subtle focus:border-accent focus:outline-none"
                    />
                    {fieldErrors.fullName && (
                      <p className="mt-1 text-xs text-danger">{fieldErrors.fullName}</p>
                    )}
                  </div>

                  <div>
                    <label
                      htmlFor="register-email"
                      className="mb-1.5 block text-xs font-medium text-ink"
                    >
                      Email address
                    </label>
                    <input
                      id="register-email"
                      type="email"
                      autoComplete="email"
                      value={email}
                      onChange={(e) => setEmail(e.target.value)}
                      placeholder="owner@company.example"
                      className="w-full rounded-md border border-line bg-[var(--input-bg)] px-3.5 py-2.5 text-sm text-ink transition-colors placeholder:text-muted-subtle focus:border-accent focus:outline-none"
                    />
                    {fieldErrors.email && (
                      <p className="mt-1 text-xs text-danger">{fieldErrors.email}</p>
                    )}
                  </div>

                  <div>
                    <label
                      htmlFor="register-password"
                      className="mb-1.5 block text-xs font-medium text-ink"
                    >
                      Password
                    </label>
                    <div className="relative">
                      <input
                        id="register-password"
                        type={showPassword ? 'text' : 'password'}
                        autoComplete="new-password"
                        value={password}
                        onChange={(e) => setPassword(e.target.value)}
                        placeholder="At least 8 characters"
                        className="w-full rounded-md border border-line bg-[var(--input-bg)] py-2.5 pr-10 pl-3.5 text-sm text-ink transition-colors placeholder:text-muted-subtle focus:border-accent focus:outline-none"
                      />
                      <button
                        type="button"
                        onClick={() => setShowPassword((v) => !v)}
                        aria-label={showPassword ? 'Hide password' : 'Show password'}
                        className="absolute top-1/2 right-3 -translate-y-1/2 text-muted transition-colors hover:text-ink"
                      >
                        {showPassword ? <EyeOff size={16} /> : <Eye size={16} />}
                      </button>
                    </div>
                    {fieldErrors.password && (
                      <p className="mt-1 text-xs text-danger">{fieldErrors.password}</p>
                    )}
                  </div>

                  <motion.button
                    type="submit"
                    disabled={submitting}
                    whileTap={{ scale: 0.99 }}
                    transition={FG_SPRING}
                    className="inline-flex w-full items-center justify-center gap-2 rounded-md bg-action px-4 py-2.5 text-sm font-semibold text-action-ink transition-colors hover:bg-action-hover disabled:opacity-60"
                  >
                    {submitting ? (
                      <>
                        <Loader2 size={16} className="animate-spin" />
                        <span>Creating account…</span>
                      </>
                    ) : (
                      <>
                        <span>Continue to email verification</span>
                        <ArrowRight size={16} />
                      </>
                    )}
                  </motion.button>
                </motion.form>
              )}
            </AnimatePresence>
          </div>
        </section>
      </div>
    </div>
  );
}
