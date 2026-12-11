import {
  Building2,
  CheckCircle2,
  FlaskConical,
  Loader2,
  LogOut,
  Radio,
  Settings,
  ShieldCheck,
  User,
} from 'lucide-react';
import { motion } from 'motion/react';
import { useState } from 'react';
import { useNavigate } from 'react-router-dom';
import { ChangePasswordModal } from '../components/ChangePasswordModal';
import { FG_SPRING, MotionItem, MotionPage } from '../components/MotionPrimitives';
import { SettingsModal } from '../components/SettingsModal';
import { SignOutConfirmModal } from '../components/SignOutConfirmModal';
import { v1Logout } from '../lib/flowguard-api';
import { getRoleLabel } from '../lib/flowguard-domain';
import { formatDateTime, getInitials } from '../lib/format';
import { useAuthStore } from '../store/auth.store';
import { useUiStore } from '../store/ui.store';

export function AccountPage() {
  const user = useAuthStore((s) => s.user);
  const refreshToken = useAuthStore((s) => s.refreshToken);
  const activeWorkspaceId = useAuthStore((s) => s.activeWorkspaceId);
  const environmentMode = useAuthStore((s) => s.environmentMode);
  const clearSession = useAuthStore((s) => s.clearSession);
  const showToast = useUiStore((s) => s.showToast);
  const navigate = useNavigate();

  const [settingsOpen, setSettingsOpen] = useState(false);
  const [changePasswordOpen, setChangePasswordOpen] = useState(false);
  const [confirmSignOutOpen, setConfirmSignOutOpen] = useState(false);
  const [signingOut, setSigningOut] = useState(false);

  if (!user) return null;

  const initials = getInitials(user.fullName);
  const activeMembership =
    user.memberships.find((m) => m.status === 'ACTIVE' && m.workspaceId === activeWorkspaceId) ??
    user.memberships.find((m) => m.status === 'ACTIVE') ??
    null;

  const handleOpenChangePassword = () => {
    setSettingsOpen(false);
    setChangePasswordOpen(true);
  };

  const handleBackToSettings = () => {
    setChangePasswordOpen(false);
    setSettingsOpen(true);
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
      {/* Profile Header with Settings Trigger */}
      <MotionItem className="flex flex-wrap items-end justify-between gap-4 border-b border-line pb-6">
        <div className="flex items-center gap-4">
          <div
            aria-hidden="true"
            className="tabular-mono flex h-12 w-12 shrink-0 items-center justify-center rounded-lg border border-accent-line bg-accent-soft text-base font-semibold text-accent"
          >
            {initials}
          </div>
          <div>
            <p className="tabular-mono text-[11px] font-medium tracking-[0.12em] text-muted-subtle uppercase">
              Profile
            </p>
            <h1 className="mt-0.5 text-2xl font-semibold tracking-tight text-ink sm:text-3xl">
              {user.fullName}
            </h1>
            <p className="mt-0.5 text-sm text-muted">{user.email}</p>
          </div>
        </div>

        <motion.button
          type="button"
          whileHover={{ y: -1 }}
          whileTap={{ scale: 0.98 }}
          transition={FG_SPRING}
          onClick={() => setSettingsOpen(true)}
          className="inline-flex min-h-10 items-center gap-2 rounded-md border border-line-strong bg-surface px-4 py-2 text-xs font-semibold text-ink transition-colors hover:bg-surface-2"
        >
          <Settings size={15} className="text-accent" />
          <span>Settings</span>
        </motion.button>
      </MotionItem>

      <div className="grid grid-cols-1 gap-6 lg:grid-cols-12">
        {/* Left: Identity & Workspace Memberships (7 cols) */}
        <MotionItem className="space-y-5 lg:col-span-7">
          <section className="rounded-lg border border-line bg-surface p-6">
            <div className="flex items-center gap-2 text-sm font-semibold text-ink">
              <User size={16} className="text-accent" />
              <span>Personal details</span>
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
                <dt className="text-muted">Email status</dt>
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
                <dt className="text-muted">Account type</dt>
                <dd className="font-medium text-ink">
                  {user.role === 'ADMIN' ? 'Platform Administrator' : 'Standard Member'}
                </dd>
              </div>
            </dl>
          </section>

          <section className="rounded-lg border border-line bg-surface p-6">
            <div className="flex items-center gap-2 text-sm font-semibold text-ink">
              <ShieldCheck size={16} className="text-accent" />
              <span>Workspace memberships</span>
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

        {/* Right: Active Workspace Snapshot & Session Control (5 cols) */}
        <MotionItem className="space-y-5 lg:col-span-5">
          <section className="rounded-lg border border-line bg-surface p-6">
            <div className="flex items-center gap-2 text-sm font-semibold text-ink">
              <Building2 size={16} className="text-accent" />
              <span>Current context</span>
            </div>
            <dl className="mt-4 space-y-3 text-sm">
              <div className="flex flex-wrap items-center justify-between gap-2 border-b border-line pb-3">
                <dt className="text-muted">Active workspace</dt>
                <dd className="font-semibold text-ink">
                  {activeMembership ? activeMembership.workspace.name : 'None selected'}
                </dd>
              </div>
              <div className="flex flex-wrap items-center justify-between gap-2">
                <dt className="text-muted">Mode</dt>
                <dd
                  className={`inline-flex items-center gap-1.5 font-medium ${
                    environmentMode === 'LIVE' ? 'text-danger' : 'text-warning'
                  }`}
                >
                  {environmentMode === 'LIVE' ? (
                    <Radio size={14} />
                  ) : (
                    <FlaskConical size={14} />
                  )}
                  <span>{environmentMode === 'LIVE' ? 'Live' : 'Sandbox'}</span>
                </dd>
              </div>
            </dl>
          </section>

          <section className="rounded-lg border border-line bg-surface p-6">
            <div className="text-sm font-semibold text-ink">Active session</div>
            <p className="mt-1 text-xs leading-relaxed text-muted">
              Signing out ends your active session on this browser immediately.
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

      {/* Settings Hub Modal */}
      <SettingsModal
        open={settingsOpen}
        onClose={() => setSettingsOpen(false)}
        onOpenChangePassword={handleOpenChangePassword}
      />

      {/* Change Password Popup Modal */}
      <ChangePasswordModal
        open={changePasswordOpen}
        onClose={() => setChangePasswordOpen(false)}
        onBack={handleBackToSettings}
      />

      {/* Sign Out Confirmation Warning */}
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
