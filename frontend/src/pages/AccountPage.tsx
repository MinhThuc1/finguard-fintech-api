import {
  AlertCircle,
  CheckCircle2,
  Eye,
  EyeOff,
  KeyRound,
  Loader2,
  LogOut,
  ShieldCheck,
  User,
} from 'lucide-react';
import { type FormEvent, useState } from 'react';
import { useNavigate } from 'react-router-dom';
import { ThemeToggleButton } from '../components/AppShell';
import { MotionItem, MotionPage } from '../components/MotionPrimitives';
import { SignOutConfirmModal } from '../components/SignOutConfirmModal';
import { changeAccountPassword, v1Logout } from '../lib/flowguard-api';
import { getRoleLabel, toFriendlyErrorMessage } from '../lib/flowguard-domain';
import { formatDateTime } from '../lib/format';
import { useAuthStore } from '../store/auth.store';
import { useUiStore } from '../store/ui.store';

export function AccountPage() {
  const user = useAuthStore((s) => s.user);
  const refreshToken = useAuthStore((s) => s.refreshToken);
  const setTokens = useAuthStore((s) => s.setTokens);
  const clearSession = useAuthStore((s) => s.clearSession);
  const showToast = useUiStore((s) => s.showToast);
  const navigate = useNavigate();

  const [currentPassword, setCurrentPassword] = useState('');
  const [newPassword, setNewPassword] = useState('');
  const [confirmPassword, setConfirmPassword] = useState('');
  const [showPasswords, setShowPasswords] = useState(false);
  const [savingPassword, setSavingPassword] = useState(false);
  const [passwordError, setPasswordError] = useState('');
  const [passwordSuccess, setPasswordSuccess] = useState('');
  const [confirmSignOutOpen, setConfirmSignOutOpen] = useState(false);
  const [signingOut, setSigningOut] = useState(false);

  if (!user) return null;

  const handlePasswordChange = async (event: FormEvent) => {
    event.preventDefault();
    setPasswordError('');
    setPasswordSuccess('');

    if (!currentPassword) {
      setPasswordError('Enter your current password.');
      return;
    }
    if (
      newPassword.length < 8 ||
      !/^(?=.*[a-z])(?=.*[A-Z])(?=.*\d)(?=.*[^A-Za-z0-9]).+$/.test(newPassword)
    ) {
      setPasswordError(
        'New password must be at least 8 characters and include uppercase, lowercase, a number, and a symbol.',
      );
      return;
    }
    if (newPassword !== confirmPassword) {
      setPasswordError('New password and confirmation do not match.');
      return;
    }

    setSavingPassword(true);
    try {
      const res = await changeAccountPassword({ currentPassword, newPassword });
      setTokens(res.accessToken);
      setCurrentPassword('');
      setNewPassword('');
      setConfirmPassword('');
      setPasswordSuccess('Your password has been updated.');
      showToast('Password updated');
    } catch (err) {
      const code = (err as { response?: { data?: { code?: string; errorCode?: string } } })
        ?.response?.data;
      if (code?.code === 'INVALID_CREDENTIALS' || code?.errorCode === 'INVALID_CREDENTIALS') {
        setPasswordError('Your current password is incorrect.');
      } else {
        setPasswordError(
          toFriendlyErrorMessage(err, 'Could not update your password right now. Please try again.'),
        );
      }
    } finally {
      setSavingPassword(false);
    }
  };

  const handleSignOut = async () => {
    setSigningOut(true);
    try {
      if (refreshToken) {
        await v1Logout(refreshToken);
      }
    } catch {
      // Always clear local session on sign out
    } finally {
      clearSession(false);
      setSigningOut(false);
      setConfirmSignOutOpen(false);
      showToast('Signed out of FlowGuard');
      navigate('/auth', { replace: true });
    }
  };

  return (
    <MotionPage className="space-y-6">
      <MotionItem className="flex flex-wrap items-end justify-between gap-4">
        <div>
          <p className="tabular-mono text-[11px] font-medium tracking-[0.12em] text-muted-subtle uppercase">
            Profile &amp; Security
          </p>
          <h1 className="mt-1 text-2xl font-semibold tracking-tight text-ink sm:text-3xl">
            Your Account
          </h1>
          <p className="mt-1 text-sm text-muted">
            Review your workspace memberships, update your password, or sign out safely.
          </p>
        </div>

        <ThemeToggleButton showLabel />
      </MotionItem>

      <div className="grid grid-cols-1 gap-6 lg:grid-cols-12">
        {/* Left: Profile & Memberships (7 cols) */}
        <MotionItem className="space-y-5 lg:col-span-7">
          <section className="rounded-lg border border-line bg-surface p-6">
            <div className="flex items-center gap-2 text-sm font-semibold text-ink">
              <User size={16} className="text-accent" />
              <span>Identity</span>
            </div>
            <dl className="mt-4 space-y-3 text-sm">
              <div className="flex flex-wrap items-center justify-between gap-2 border-b border-line pb-3">
                <dt className="text-muted">Full name</dt>
                <dd className="font-semibold text-ink">{user.fullName}</dd>
              </div>
              <div className="flex flex-wrap items-center justify-between gap-2 border-b border-line pb-3">
                <dt className="text-muted">Email address</dt>
                <dd className="font-medium text-ink">{user.email}</dd>
              </div>
              <div className="flex flex-wrap items-center justify-between gap-2 border-b border-line pb-3">
                <dt className="text-muted">Email verification</dt>
                <dd className="inline-flex items-center gap-1.5 font-medium text-success">
                  <CheckCircle2 size={14} />
                  <span>
                    {user.emailVerifiedAt
                      ? `Verified · ${formatDateTime(user.emailVerifiedAt)}`
                      : 'Active'}
                  </span>
                </dd>
              </div>
              <div className="flex flex-wrap items-center justify-between gap-2">
                <dt className="text-muted">Platform role</dt>
                <dd className="font-medium text-ink">
                  {user.role === 'ADMIN' ? 'Platform Administrator' : 'Standard Member'}
                </dd>
              </div>
            </dl>
          </section>

          <section className="rounded-lg border border-line bg-surface p-6">
            <div className="flex items-center gap-2 text-sm font-semibold text-ink">
              <ShieldCheck size={16} className="text-accent" />
              <span>Workspace Memberships</span>
            </div>

            {user.memberships.length === 0 ? (
              <p className="mt-3 text-xs text-muted">
                You are not a member of any workspace yet.
              </p>
            ) : (
              <div className="mt-4 divide-y divide-line">
                {user.memberships.map((m) => (
                  <div
                    key={m.id}
                    className="flex flex-wrap items-center justify-between gap-3 py-3 first:pt-0 last:pb-0"
                  >
                    <div>
                      <div className="text-sm font-semibold text-ink">{m.workspace.name}</div>
                      <div className="mt-0.5 text-xs text-muted">
                        {m.roles.map(getRoleLabel).join(' · ')}
                      </div>
                    </div>
                    <span
                      className={`rounded border px-2 py-0.5 text-[11px] font-medium ${
                        m.status === 'ACTIVE'
                          ? 'border-success-line bg-success-soft text-success'
                          : 'border-warning-line bg-warning-soft text-warning'
                      }`}
                    >
                      {m.status === 'ACTIVE' ? 'Active' : 'Pending invite'}
                    </span>
                  </div>
                ))}
              </div>
            )}
          </section>
        </MotionItem>

        {/* Right: Password & Session Controls (5 cols) */}
        <MotionItem className="space-y-5 lg:col-span-5">
          <section className="rounded-lg border border-line bg-surface p-6">
            <div className="flex items-center justify-between gap-2">
              <div className="flex items-center gap-2 text-sm font-semibold text-ink">
                <KeyRound size={16} className="text-accent" />
                <span>Change password</span>
              </div>
              <button
                type="button"
                onClick={() => setShowPasswords((v) => !v)}
                className="inline-flex items-center gap-1 text-xs text-muted hover:text-ink"
              >
                {showPasswords ? <EyeOff size={14} /> : <Eye size={14} />}
                <span>{showPasswords ? 'Hide' : 'Show'}</span>
              </button>
            </div>

            {passwordError && (
              <div
                role="alert"
                className="mt-3 flex items-start gap-2 rounded-md border border-danger-line bg-danger-soft px-3 py-2.5 text-xs text-danger"
              >
                <AlertCircle size={14} className="mt-0.5 shrink-0" />
                <span>{passwordError}</span>
              </div>
            )}

            {passwordSuccess && (
              <div
                role="status"
                className="mt-3 flex items-start gap-2 rounded-md border border-success-line bg-success-soft px-3 py-2.5 text-xs text-success"
              >
                <CheckCircle2 size={14} className="mt-0.5 shrink-0" />
                <span>{passwordSuccess}</span>
              </div>
            )}

            <form onSubmit={handlePasswordChange} className="mt-4 space-y-3.5">
              <div>
                <label
                  htmlFor="current-pw"
                  className="mb-1 block text-xs font-medium text-ink"
                >
                  Current password
                </label>
                <input
                  id="current-pw"
                  type={showPasswords ? 'text' : 'password'}
                  autoComplete="current-password"
                  value={currentPassword}
                  onChange={(e) => setCurrentPassword(e.target.value)}
                  className="w-full rounded-md border border-line bg-[var(--input-bg)] px-3 py-2 text-sm text-ink focus:border-accent focus:outline-none"
                />
              </div>

              <div>
                <label htmlFor="new-pw" className="mb-1 block text-xs font-medium text-ink">
                  New password
                </label>
                <input
                  id="new-pw"
                  type={showPasswords ? 'text' : 'password'}
                  autoComplete="new-password"
                  value={newPassword}
                  onChange={(e) => setNewPassword(e.target.value)}
                  className="w-full rounded-md border border-line bg-[var(--input-bg)] px-3 py-2 text-sm text-ink focus:border-accent focus:outline-none"
                />
              </div>

              <div>
                <label
                  htmlFor="confirm-pw"
                  className="mb-1 block text-xs font-medium text-ink"
                >
                  Confirm new password
                </label>
                <input
                  id="confirm-pw"
                  type={showPasswords ? 'text' : 'password'}
                  autoComplete="new-password"
                  value={confirmPassword}
                  onChange={(e) => setConfirmPassword(e.target.value)}
                  className="w-full rounded-md border border-line bg-[var(--input-bg)] px-3 py-2 text-sm text-ink focus:border-accent focus:outline-none"
                />
              </div>

              <button
                type="submit"
                disabled={savingPassword}
                className="inline-flex w-full items-center justify-center gap-2 rounded-md bg-action px-4 py-2.5 text-xs font-semibold text-action-ink transition-colors hover:bg-action-hover disabled:opacity-60"
              >
                {savingPassword && <Loader2 size={14} className="animate-spin" />}
                <span>Update password</span>
              </button>
            </form>
          </section>

          <section className="rounded-lg border border-line bg-surface p-6">
            <div className="text-sm font-semibold text-ink">Active session</div>
            <p className="mt-1 text-xs leading-relaxed text-muted">
              Signing out revokes this browser’s active session on the server immediately.
            </p>
            <button
              type="button"
              disabled={signingOut}
              onClick={() => setConfirmSignOutOpen(true)}
              className="mt-4 inline-flex w-full items-center justify-center gap-2 rounded-md border border-danger-line bg-danger-soft px-4 py-2.5 text-xs font-semibold text-danger transition-opacity hover:opacity-90 disabled:opacity-60"
            >
              {signingOut ? <Loader2 size={14} className="animate-spin" /> : <LogOut size={14} />}
              <span>Sign out</span>
            </button>
          </section>
        </MotionItem>
      </div>

      <SignOutConfirmModal
        open={confirmSignOutOpen}
        signingOut={signingOut}
        userEmail={user.email}
        onCancel={() => setConfirmSignOutOpen(false)}
        onConfirm={() => void handleSignOut()}
      />
    </MotionPage>
  );
}
