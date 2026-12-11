import {
  AlertCircle,
  Check,
  CheckCircle2,
  Copy,
  Loader2,
  MailCheck,
  RefreshCw,
  ShieldAlert,
  UserMinus,
  UserPlus,
  Users,
  X,
} from 'lucide-react';
import { AnimatePresence, motion } from 'motion/react';
import { type FormEvent, useCallback, useEffect, useState } from 'react';
import { useSearchParams } from 'react-router-dom';
import { FG_EASE, FG_SPRING, MotionItem, MotionPage } from '../components/MotionPrimitives';
import { RoleIcon } from '../components/RoleIcon';
import {
  v1FetchMe,
  v1InviteMember,
  v1ListMembers,
  v1RedeemInvitation,
  v1UpdateMember,
} from '../lib/flowguard-api';
import {
  getRoleDescription,
  getRoleLabel,
  getRolePermissions,
  toFriendlyErrorMessage,
} from '../lib/flowguard-domain';
import { formatDateTime } from '../lib/format';
import { useAuthStore } from '../store/auth.store';
import { useUiStore } from '../store/ui.store';
import type { WorkspaceMemberRecord, WorkspaceRole } from '../types';

const ALL_ROLES: WorkspaceRole[] = ['OWNER', 'CASHIER', 'FINANCE', 'APPROVER', 'AUDITOR'];

export function TeamPage() {
  const [searchParams, setSearchParams] = useSearchParams();
  const user = useAuthStore((s) => s.user);
  const activeWorkspaceId = useAuthStore((s) => s.activeWorkspaceId);
  const setUser = useAuthStore((s) => s.setUser);
  const setActiveWorkspaceId = useAuthStore((s) => s.setActiveWorkspaceId);
  const showToast = useUiStore((s) => s.showToast);

  const [members, setMembers] = useState<WorkspaceMemberRecord[]>([]);
  const [loadingMembers, setLoadingMembers] = useState(false);
  const [membersError, setMembersError] = useState('');

  // Modal open state
  const [inviteModalOpen, setInviteModalOpen] = useState(false);
  const [redeemModalOpen, setRedeemModalOpen] = useState(() =>
    Boolean(searchParams.get('inviteWorkspace') || searchParams.get('inviteToken')),
  );

  // Invite form state
  const [inviteEmail, setInviteEmail] = useState('');
  const [inviteRoles, setInviteRoles] = useState<WorkspaceRole[]>(['CASHIER']);
  const [inviting, setInviting] = useState(false);
  const [inviteError, setInviteError] = useState('');
  const [issuedInvite, setIssuedInvite] = useState<{
    email: string;
    token?: string;
    link?: string;
  } | null>(null);
  const [copiedInvite, setCopiedInvite] = useState(false);

  // Role edit / revoke state
  const [editingMemberId, setEditingMemberId] = useState<string | null>(null);
  const [editingRoles, setEditingRoles] = useState<WorkspaceRole[]>([]);
  const [updatingMemberId, setUpdatingMemberId] = useState<string | null>(null);
  const [confirmRevokeId, setConfirmRevokeId] = useState<string | null>(null);
  const [memberActionError, setMemberActionError] = useState('');

  // Redeem invitation state
  const [redeemWorkspaceId, setRedeemWorkspaceId] = useState(
    searchParams.get('inviteWorkspace') ?? '',
  );
  const [redeemToken, setRedeemToken] = useState(searchParams.get('inviteToken') ?? '');
  const [redeeming, setRedeeming] = useState(false);
  const [redeemError, setRedeemError] = useState('');

  const activeMembership =
    user?.memberships.find((m) => m.status === 'ACTIVE' && m.workspaceId === activeWorkspaceId) ??
    null;
  const pendingInvites = user?.memberships.filter((m) => m.status === 'INVITED') ?? [];
  const perms = getRolePermissions(activeMembership?.roles ?? [], user?.role);

  const paramWs = searchParams.get('inviteWorkspace') ?? '';
  const paramToken = searchParams.get('inviteToken') ?? '';
  const firstPendingWsId = pendingInvites[0]?.workspaceId ?? '';

  useEffect(() => {
    if (paramWs) setRedeemWorkspaceId(paramWs);
    if (paramToken) setRedeemToken(paramToken);
    if (paramWs || paramToken) setRedeemModalOpen(true);
  }, [paramWs, paramToken]);

  useEffect(() => {
    if (!paramWs && firstPendingWsId) {
      setRedeemWorkspaceId((prev) => prev || firstPendingWsId);
    }
  }, [paramWs, firstPendingWsId]);

  useEffect(() => {
    if (!inviteModalOpen && !redeemModalOpen) return;
    const handleKeyDown = (event: KeyboardEvent) => {
      if (event.key !== 'Escape') return;
      if (inviteModalOpen && !inviting) setInviteModalOpen(false);
      if (redeemModalOpen && !redeeming) setRedeemModalOpen(false);
    };
    document.addEventListener('keydown', handleKeyDown);
    return () => document.removeEventListener('keydown', handleKeyDown);
  }, [inviteModalOpen, redeemModalOpen, inviting, redeeming]);

  const loadMembers = useCallback(async () => {
    if (!activeWorkspaceId || !perms.canViewTeam) {
      setMembers([]);
      return;
    }
    setLoadingMembers(true);
    setMembersError('');
    try {
      const items = await v1ListMembers(activeWorkspaceId);
      setMembers(items);
    } catch (err) {
      setMembersError(toFriendlyErrorMessage(err, 'Could not load the team list right now.'));
    } finally {
      setLoadingMembers(false);
    }
  }, [activeWorkspaceId, perms.canViewTeam]);

  useEffect(() => {
    void loadMembers();
  }, [loadMembers]);

  if (!user) return null;

  const toggleRoleInList = (list: WorkspaceRole[], role: WorkspaceRole): WorkspaceRole[] => {
    if (list.includes(role)) {
      return list.length > 1 ? list.filter((r) => r !== role) : list;
    }
    return [...list, role];
  };

  const openInviteModal = () => {
    setInviteError('');
    setIssuedInvite(null);
    setInviteModalOpen(true);
  };

  const openRedeemModal = () => {
    setRedeemError('');
    setRedeemModalOpen(true);
  };

  const handleInviteSubmit = async (event: FormEvent) => {
    event.preventDefault();
    if (!activeWorkspaceId) return;
    setInviteError('');
    setIssuedInvite(null);

    const cleanEmail = inviteEmail.trim().toLowerCase();
    if (!cleanEmail || !cleanEmail.includes('@')) {
      setInviteError('Enter the teammate’s registered FlowGuard email address.');
      return;
    }
    if (inviteRoles.length === 0) {
      setInviteError('Select at least one role for this teammate.');
      return;
    }

    setInviting(true);
    try {
      const res = await v1InviteMember(activeWorkspaceId, {
        email: cleanEmail,
        roles: inviteRoles,
      });
      const devToken = res.devInvitationToken;
      const link = devToken
        ? `${window.location.origin}/auth?inviteWorkspace=${encodeURIComponent(activeWorkspaceId)}&inviteToken=${encodeURIComponent(devToken)}`
        : undefined;
      setIssuedInvite({ email: cleanEmail, token: devToken, link });
      setInviteEmail('');
      showToast(`Invitation sent to ${cleanEmail}`);
      await loadMembers();
    } catch (err) {
      setInviteError(
        toFriendlyErrorMessage(err, 'Could not send that invitation. Please try again.'),
      );
    } finally {
      setInviting(false);
    }
  };

  const handleSaveRoles = async (memberId: string) => {
    if (!activeWorkspaceId || editingRoles.length === 0) return;
    setMemberActionError('');
    setUpdatingMemberId(memberId);
    try {
      await v1UpdateMember(activeWorkspaceId, memberId, { roles: editingRoles });
      setEditingMemberId(null);
      showToast('Member roles updated');
      const refreshedUser = await v1FetchMe();
      setUser(refreshedUser);
      const refreshedMembership = refreshedUser.memberships.find(
        (m) => m.status === 'ACTIVE' && m.workspaceId === activeWorkspaceId,
      );
      if (
        refreshedMembership?.roles.includes('OWNER') ||
        refreshedMembership?.roles.includes('AUDITOR')
      ) {
        await loadMembers();
      } else {
        setMembers([]);
      }
    } catch (err) {
      setMemberActionError(
        toFriendlyErrorMessage(err, 'Could not update member roles right now.'),
      );
    } finally {
      setUpdatingMemberId(null);
    }
  };

  const handleRevokeMember = async (memberId: string) => {
    if (!activeWorkspaceId) return;
    setMemberActionError('');
    setUpdatingMemberId(memberId);
    try {
      await v1UpdateMember(activeWorkspaceId, memberId, { status: 'REVOKED' });
      setConfirmRevokeId(null);
      showToast('Member access revoked');
      const refreshedUser = await v1FetchMe();
      setUser(refreshedUser);
      const stillCanView = refreshedUser.memberships.some(
        (m) =>
          m.status === 'ACTIVE' &&
          m.workspaceId === activeWorkspaceId &&
          (m.roles.includes('OWNER') || m.roles.includes('AUDITOR')),
      );
      if (stillCanView) {
        await loadMembers();
      } else {
        setMembers([]);
      }
    } catch (err) {
      setMemberActionError(
        toFriendlyErrorMessage(err, 'Could not revoke this member right now.'),
      );
    } finally {
      setUpdatingMemberId(null);
    }
  };

  const handleRedeemSubmit = async (event: FormEvent) => {
    event.preventDefault();
    setRedeemError('');
    const wsId = redeemWorkspaceId.trim();
    const token = redeemToken.trim();
    if (!wsId || token.length < 16) {
      setRedeemError('Provide both the workspace reference and the invitation code.');
      return;
    }

    setRedeeming(true);
    try {
      await v1RedeemInvitation(wsId, token);
      const updatedUser = await v1FetchMe();
      setUser(updatedUser);
      setActiveWorkspaceId(wsId);
      setRedeemToken('');
      setRedeemModalOpen(false);
      if (searchParams.has('inviteToken') || searchParams.has('inviteWorkspace')) {
        const next = new URLSearchParams(searchParams);
        next.delete('inviteWorkspace');
        next.delete('inviteToken');
        setSearchParams(next, { replace: true });
      }
      showToast('Workspace invitation accepted');
    } catch (err) {
      setRedeemError(
        toFriendlyErrorMessage(
          err,
          'Could not redeem that invitation. Check the details and try again.',
        ),
      );
    } finally {
      setRedeeming(false);
    }
  };

  const copyText = async (text: string) => {
    try {
      await navigator.clipboard.writeText(text);
      setCopiedInvite(true);
      showToast('Copied to clipboard');
      setTimeout(() => setCopiedInvite(false), 2000);
    } catch {
      showToast('Copy failed — select and copy manually');
    }
  };

  return (
    <MotionPage className="space-y-6">
      <MotionItem className="flex flex-wrap items-end justify-between gap-4">
        <div>
          <p className="tabular-mono text-[11px] font-medium tracking-[0.12em] text-muted-subtle uppercase">
            Team &amp; Permissions
          </p>
          <h1 className="mt-1 text-2xl font-semibold tracking-tight text-ink sm:text-3xl">
            Workspace Members
          </h1>
          <p className="mt-1 text-sm text-muted">
            {activeMembership
              ? `Manage roles and invitations for ${activeMembership.workspace.name}.`
              : 'Accept a workspace invitation or create a workspace from Overview.'}
          </p>
        </div>

        {/* Bare icon triggers (no box) beside Refresh */}
        <div className="flex items-center gap-3">
          {perms.canManageTeam && activeMembership && (
            <motion.button
              type="button"
              whileHover={{ y: -1 }}
              whileTap={{ scale: 0.92 }}
              transition={FG_SPRING}
              onClick={openInviteModal}
              aria-label="Invite teammate"
              title="Invite teammate"
              className="inline-flex h-9 w-9 items-center justify-center text-muted transition-colors hover:text-ink"
            >
              <UserPlus size={19} />
            </motion.button>
          )}

          <motion.button
            type="button"
            whileHover={{ y: -1 }}
            whileTap={{ scale: 0.92 }}
            transition={FG_SPRING}
            onClick={openRedeemModal}
            aria-label="Accept workspace invitation"
            title="Accept workspace invitation"
            className="relative inline-flex h-9 w-9 items-center justify-center text-muted transition-colors hover:text-ink"
          >
            <MailCheck size={19} />
            {pendingInvites.length > 0 && (
              <span
                className="absolute top-1.5 right-1.5 h-1.5 w-1.5 rounded-full bg-accent"
                aria-hidden="true"
              />
            )}
          </motion.button>

          {perms.canViewTeam && activeWorkspaceId && (
            <button
              type="button"
              onClick={() => void loadMembers()}
              disabled={loadingMembers}
              className="inline-flex items-center gap-2 rounded-md border border-line bg-surface px-3.5 py-2 text-xs font-medium text-ink transition-colors hover:border-line-strong"
            >
              <RefreshCw size={14} className={loadingMembers ? 'animate-spin' : ''} />
              <span>Refresh</span>
            </button>
          )}
        </div>
      </MotionItem>

      {/* Full-Width Member Roster */}
      <MotionItem>
        {!activeMembership ? (
          <div className="rounded-lg border border-line bg-surface p-6">
            <div className="flex items-center gap-2 text-sm font-semibold text-ink">
              <Users size={17} className="text-accent" />
              <span>No active workspace selected</span>
            </div>
            <p className="mt-2 text-sm text-muted">
              Create a workspace from Overview or use the invitation icon above to join an existing
              workspace.
            </p>
          </div>
        ) : !perms.canViewTeam ? (
          <div className="rounded-lg border border-line bg-surface p-6">
            <div className="flex items-center gap-2 text-sm font-semibold text-ink">
              <ShieldAlert size={17} className="text-warning" />
              <span>Team directory is restricted</span>
            </div>
            <p className="mt-2 text-sm leading-relaxed text-muted">
              Only Workspace Owners and Auditors can view the full member directory. Your active
              role{activeMembership.roles.length > 1 ? 's' : ''} here:{' '}
              <strong className="text-ink">
                {activeMembership.roles.map(getRoleLabel).join(', ')}
              </strong>
              .
            </p>
          </div>
        ) : (
          <section className="rounded-lg border border-line bg-surface">
            <div className="flex items-center justify-between border-b border-line px-5 py-4">
              <div className="flex items-center gap-2 text-sm font-semibold text-ink">
                <Users size={16} className="text-accent" />
                <span>Members ({members.length})</span>
              </div>
              {!perms.canManageTeam && (
                <span className="text-xs text-muted">Read-only access</span>
              )}
            </div>

            {membersError && (
              <div className="m-5 flex items-start gap-2 rounded-md border border-danger-line bg-danger-soft px-3.5 py-2.5 text-xs text-danger">
                <AlertCircle size={15} className="mt-0.5 shrink-0" />
                <span>{membersError}</span>
              </div>
            )}

            {memberActionError && (
              <div className="mx-5 mt-4 flex items-start gap-2 rounded-md border border-danger-line bg-danger-soft px-3.5 py-2.5 text-xs text-danger">
                <AlertCircle size={15} className="mt-0.5 shrink-0" />
                <span>{memberActionError}</span>
              </div>
            )}

            {loadingMembers ? (
              <div className="flex items-center gap-2 px-5 py-8 text-sm text-muted">
                <Loader2 size={16} className="animate-spin" />
                <span>Loading workspace members…</span>
              </div>
            ) : members.length === 0 ? (
              <div className="px-5 py-8 text-sm text-muted">No members found yet.</div>
            ) : (
              <div className="divide-y divide-line">
                {members.map((member) => {
                  const isEditing = editingMemberId === member.id;
                  const isConfirmingRevoke = confirmRevokeId === member.id;
                  const isSelf = member.userId === user.id;
                  const isBusy = updatingMemberId === member.id;

                  return (
                    <div key={member.id} className="px-5 py-4">
                      <div className="flex flex-wrap items-start justify-between gap-3">
                        <div className="min-w-0">
                          <div className="flex flex-wrap items-center gap-2">
                            <span className="text-sm font-semibold text-ink">
                              {member.user.fullName}
                            </span>
                            {isSelf && (
                              <span className="text-[11px] font-medium text-accent">(You)</span>
                            )}
                            <span
                              className={`rounded border px-1.5 py-0.5 text-[10px] font-medium ${
                                member.status === 'ACTIVE'
                                  ? 'border-success-line bg-success-soft text-success'
                                  : member.status === 'INVITED'
                                    ? 'border-warning-line bg-warning-soft text-warning'
                                    : 'border-line bg-surface-2 text-muted'
                              }`}
                            >
                              {member.status === 'ACTIVE'
                                ? 'Active'
                                : member.status === 'INVITED'
                                  ? 'Invited'
                                  : 'Revoked'}
                            </span>
                          </div>
                          <div className="mt-0.5 text-xs text-muted">{member.user.email}</div>
                          <div className="mt-2 flex flex-wrap gap-1.5">
                            {member.roles.map((r) => (
                              <span
                                key={r}
                                className="inline-flex items-center gap-1.5 rounded border border-line bg-surface-2 px-2 py-0.5 text-[11px] font-medium text-ink"
                              >
                                <RoleIcon role={r} size={12} className="text-accent" />
                                <span>{getRoleLabel(r)}</span>
                              </span>
                            ))}
                          </div>
                          <div className="tabular-mono mt-1.5 text-[11px] text-muted-subtle">
                            Added {formatDateTime(member.createdAt)}
                          </div>
                        </div>

                        {perms.canManageTeam && member.status !== 'REVOKED' && (
                          <div className="flex items-center gap-2">
                            <button
                              type="button"
                              disabled={isBusy}
                              onClick={() => {
                                if (isEditing) {
                                  setEditingMemberId(null);
                                } else {
                                  setEditingMemberId(member.id);
                                  setEditingRoles([...member.roles]);
                                  setConfirmRevokeId(null);
                                  setMemberActionError('');
                                }
                              }}
                              className="rounded-md border border-line bg-surface-2 px-2.5 py-1.5 text-xs font-medium text-ink transition-colors hover:border-line-strong"
                            >
                              {isEditing ? 'Close' : 'Edit roles'}
                            </button>
                            <button
                              type="button"
                              disabled={isBusy}
                              onClick={() => {
                                setConfirmRevokeId(isConfirmingRevoke ? null : member.id);
                                setEditingMemberId(null);
                                setMemberActionError('');
                              }}
                              title="Revoke member access"
                              className="inline-flex items-center gap-1 rounded-md border border-danger-line bg-danger-soft px-2.5 py-1.5 text-xs font-medium text-danger transition-opacity hover:opacity-90"
                            >
                              <UserMinus size={13} />
                              <span>Revoke</span>
                            </button>
                          </div>
                        )}
                      </div>

                      {isEditing && (
                        <div className="mt-4 rounded-md border border-line bg-bg p-3.5">
                          <div className="text-xs font-medium text-ink">Select assigned roles</div>
                          <div className="mt-2.5 flex flex-wrap gap-2">
                            {ALL_ROLES.map((role) => {
                              const checked = editingRoles.includes(role);
                              return (
                                <button
                                  key={role}
                                  type="button"
                                  onClick={() => {
                                    setEditingRoles((prev) => toggleRoleInList(prev, role));
                                    if (memberActionError) setMemberActionError('');
                                  }}
                                  className={`rounded-md border px-2.5 py-1.5 text-xs font-medium transition-colors ${
                                    checked
                                      ? 'border-accent-line bg-accent-soft text-accent'
                                      : 'border-line bg-surface text-muted hover:text-ink'
                                  }`}
                                >
                                  {getRoleLabel(role)}
                                </button>
                              );
                            })}
                          </div>
                          <div className="mt-3 flex justify-end gap-2">
                            <button
                              type="button"
                              onClick={() => setEditingMemberId(null)}
                              className="rounded-md border border-line px-3 py-1.5 text-xs text-muted hover:text-ink"
                            >
                              Cancel
                            </button>
                            <button
                              type="button"
                              disabled={isBusy}
                              onClick={() => void handleSaveRoles(member.id)}
                              className="inline-flex items-center gap-1.5 rounded-md bg-action px-3.5 py-1.5 text-xs font-semibold text-action-ink hover:bg-action-hover disabled:opacity-60"
                            >
                              {isBusy && <Loader2 size={13} className="animate-spin" />}
                              <span>Save roles</span>
                            </button>
                          </div>
                        </div>
                      )}

                      {isConfirmingRevoke && (
                        <div className="mt-4 flex flex-wrap items-center justify-between gap-3 rounded-md border border-danger-line bg-danger-soft px-3.5 py-3 text-xs text-danger">
                          <span>
                            Revoke workspace access for <strong>{member.user.fullName}</strong>?
                          </span>
                          <div className="flex items-center gap-2">
                            <button
                              type="button"
                              onClick={() => setConfirmRevokeId(null)}
                              className="rounded border border-line bg-surface px-2.5 py-1 text-ink"
                            >
                              Cancel
                            </button>
                            <button
                              type="button"
                              disabled={isBusy}
                              onClick={() => void handleRevokeMember(member.id)}
                              className="inline-flex items-center gap-1 rounded border border-danger bg-surface px-3 py-1 font-semibold text-danger disabled:opacity-60"
                            >
                              {isBusy && <Loader2 size={12} className="animate-spin" />}
                              <span>Confirm revoke</span>
                            </button>
                          </div>
                        </div>
                      )}
                    </div>
                  );
                })}
              </div>
            )}
          </section>
        )}
      </MotionItem>

      {/* Modal 1: Invite Teammate */}
      <AnimatePresence>
        {inviteModalOpen && perms.canManageTeam && activeMembership && (
          <motion.div
            initial={{ opacity: 0 }}
            animate={{ opacity: 1 }}
            exit={{ opacity: 0 }}
            transition={{ duration: 0.16, ease: FG_EASE }}
            onClick={() => {
              if (!inviting) setInviteModalOpen(false);
            }}
            className="fixed inset-0 z-50 grid place-items-center bg-black/60 p-4 backdrop-blur-xs"
          >
            <motion.div
              role="dialog"
              aria-modal="true"
              aria-labelledby="invite-modal-title"
              initial={{ opacity: 0, y: 12, scale: 0.98 }}
              animate={{ opacity: 1, y: 0, scale: 1 }}
              exit={{ opacity: 0, y: 8, scale: 0.98 }}
              transition={{ duration: 0.18, ease: FG_EASE }}
              onClick={(e) => e.stopPropagation()}
              className="max-h-[90svh] w-full max-w-md overflow-y-auto rounded-lg border border-line-strong bg-surface p-6"
              style={{ boxShadow: 'var(--float-shadow)' }}
            >
              <div className="flex items-center justify-between gap-3 border-b border-line pb-4">
                <div className="flex items-center gap-2.5">
                  <UserPlus size={17} className="shrink-0 text-accent" />
                  <h2
                    id="invite-modal-title"
                    className="text-base font-semibold tracking-tight text-ink"
                  >
                    Invite a teammate
                  </h2>
                </div>
                <button
                  type="button"
                  disabled={inviting}
                  onClick={() => setInviteModalOpen(false)}
                  aria-label="Close invite dialog"
                  className="text-muted transition-colors hover:text-ink disabled:opacity-50"
                >
                  <X size={18} />
                </button>
              </div>

              {inviteError && (
                <div
                  role="alert"
                  className="mt-4 flex items-start gap-2 rounded-md border border-danger-line bg-danger-soft px-3 py-2.5 text-xs text-danger"
                >
                  <AlertCircle size={14} className="mt-0.5 shrink-0" />
                  <span>{inviteError}</span>
                </div>
              )}

              <form onSubmit={handleInviteSubmit} className="mt-4 space-y-4">
                <div>
                  <label
                    htmlFor="invite-email"
                    className="mb-1.5 block text-xs font-medium text-ink"
                  >
                    Teammate email
                  </label>
                  <input
                    id="invite-email"
                    type="email"
                    value={inviteEmail}
                    onFocus={() => {
                      if (inviteError) setInviteError('');
                    }}
                    onChange={(e) => {
                      setInviteEmail(e.target.value);
                      if (inviteError) setInviteError('');
                    }}
                    placeholder="finance@company.example"
                    className="w-full rounded-md border border-line bg-[var(--input-bg)] px-3.5 py-2 text-sm text-ink placeholder:text-muted-subtle focus:border-accent focus:outline-none"
                  />
                </div>

                <div>
                  <div className="mb-2 text-xs font-medium text-ink">Roles</div>
                  <div className="space-y-2">
                    {ALL_ROLES.map((role) => {
                      const checked = inviteRoles.includes(role);
                      return (
                        <label
                          key={role}
                          className={`flex cursor-pointer items-start gap-2.5 rounded-md border p-2.5 transition-colors ${
                            checked
                              ? 'border-accent-line bg-accent-soft'
                              : 'border-line bg-bg hover:border-line-strong'
                          }`}
                        >
                          <input
                            type="checkbox"
                            checked={checked}
                            onFocus={() => {
                              if (inviteError) setInviteError('');
                            }}
                            onChange={() => {
                              setInviteRoles((prev) => toggleRoleInList(prev, role));
                              if (inviteError) setInviteError('');
                            }}
                            className="mt-0.5 accent-[var(--accent)]"
                          />
                          <div className="min-w-0">
                            <div className="text-xs font-semibold text-ink">
                              {getRoleLabel(role)}
                            </div>
                            <div className="text-[11px] text-muted">
                              {getRoleDescription(role)}
                            </div>
                          </div>
                        </label>
                      );
                    })}
                  </div>
                </div>

                <div className="flex items-center justify-end gap-2.5 pt-1">
                  <button
                    type="button"
                    disabled={inviting}
                    onClick={() => setInviteModalOpen(false)}
                    className="rounded-md border border-line bg-surface-2 px-4 py-2 text-xs font-medium text-ink transition-colors hover:border-line-strong"
                  >
                    Cancel
                  </button>
                  <button
                    type="submit"
                    disabled={inviting}
                    className="inline-flex items-center justify-center gap-2 rounded-md bg-action px-4 py-2 text-xs font-semibold text-action-ink transition-colors hover:bg-action-hover disabled:opacity-60"
                  >
                    {inviting ? (
                      <>
                        <Loader2 size={14} className="animate-spin" />
                        <span>Sending…</span>
                      </>
                    ) : (
                      <>
                        <UserPlus size={14} />
                        <span>Send invitation</span>
                      </>
                    )}
                  </button>
                </div>
              </form>

              {issuedInvite && (
                <div className="mt-4 rounded-md border border-success-line bg-success-soft p-3.5 text-xs">
                  <div className="flex items-center gap-1.5 font-semibold text-success">
                    <CheckCircle2 size={14} />
                    <span>Invitation issued for {issuedInvite.email}</span>
                  </div>
                  {issuedInvite.link && (
                    <div className="mt-2.5 flex flex-wrap gap-2">
                      <button
                        type="button"
                        onClick={() => void copyText(issuedInvite.link!)}
                        className="inline-flex items-center gap-1.5 rounded border border-line-strong bg-surface px-2.5 py-1.5 text-[11px] font-medium text-ink"
                      >
                        {copiedInvite ? <Check size={13} /> : <Copy size={13} />}
                        <span>Copy invite link</span>
                      </button>
                      {issuedInvite.token && (
                        <button
                          type="button"
                          onClick={() => void copyText(issuedInvite.token!)}
                          className="inline-flex items-center gap-1.5 rounded border border-line bg-surface px-2.5 py-1.5 text-[11px] font-medium text-muted hover:text-ink"
                        >
                          <Copy size={13} />
                          <span>Copy code</span>
                        </button>
                      )}
                    </div>
                  )}
                </div>
              )}
            </motion.div>
          </motion.div>
        )}
      </AnimatePresence>

      {/* Modal 2: Accept a Workspace Invitation */}
      <AnimatePresence>
        {redeemModalOpen && (
          <motion.div
            initial={{ opacity: 0 }}
            animate={{ opacity: 1 }}
            exit={{ opacity: 0 }}
            transition={{ duration: 0.16, ease: FG_EASE }}
            onClick={() => {
              if (!redeeming) setRedeemModalOpen(false);
            }}
            className="fixed inset-0 z-50 grid place-items-center bg-black/60 p-4 backdrop-blur-xs"
          >
            <motion.div
              role="dialog"
              aria-modal="true"
              aria-labelledby="redeem-modal-title"
              initial={{ opacity: 0, y: 12, scale: 0.98 }}
              animate={{ opacity: 1, y: 0, scale: 1 }}
              exit={{ opacity: 0, y: 8, scale: 0.98 }}
              transition={{ duration: 0.18, ease: FG_EASE }}
              onClick={(e) => e.stopPropagation()}
              className="w-full max-w-md rounded-lg border border-line-strong bg-surface p-6"
              style={{ boxShadow: 'var(--float-shadow)' }}
            >
              <div className="flex items-center justify-between gap-3 border-b border-line pb-4">
                <div className="flex items-center gap-2.5">
                  <MailCheck size={17} className="shrink-0 text-accent" />
                  <h2
                    id="redeem-modal-title"
                    className="text-base font-semibold tracking-tight text-ink"
                  >
                    Accept workspace invitation
                  </h2>
                </div>
                <button
                  type="button"
                  disabled={redeeming}
                  onClick={() => setRedeemModalOpen(false)}
                  aria-label="Close invitation dialog"
                  className="text-muted transition-colors hover:text-ink disabled:opacity-50"
                >
                  <X size={18} />
                </button>
              </div>

              {redeemError && (
                <div
                  role="alert"
                  className="mt-4 flex items-start gap-2 rounded-md border border-danger-line bg-danger-soft px-3 py-2.5 text-xs text-danger"
                >
                  <AlertCircle size={14} className="mt-0.5 shrink-0" />
                  <span>{redeemError}</span>
                </div>
              )}

              <form onSubmit={handleRedeemSubmit} className="mt-4 space-y-3.5">
                {pendingInvites.length > 0 && (
                  <div>
                    <label
                      htmlFor="pending-ws-select"
                      className="mb-1.5 block text-xs font-medium text-ink"
                    >
                      Pending invitations
                    </label>
                    <select
                      id="pending-ws-select"
                      value={redeemWorkspaceId}
                      onFocus={() => {
                        if (redeemError) setRedeemError('');
                      }}
                      onChange={(e) => {
                        setRedeemWorkspaceId(e.target.value);
                        if (redeemError) setRedeemError('');
                      }}
                      className="w-full rounded-md border border-line bg-[var(--input-bg)] px-3 py-2 text-xs text-ink focus:border-accent focus:outline-none"
                    >
                      <option value="">Choose a pending workspace…</option>
                      {pendingInvites.map((inv) => (
                        <option key={inv.workspaceId} value={inv.workspaceId}>
                          {inv.workspace.name} ({inv.roles.map(getRoleLabel).join(', ')})
                        </option>
                      ))}
                    </select>
                  </div>
                )}

                <div>
                  <label
                    htmlFor="redeem-ws-id"
                    className="mb-1.5 block text-xs font-medium text-ink"
                  >
                    Workspace reference
                  </label>
                  <input
                    id="redeem-ws-id"
                    type="text"
                    value={redeemWorkspaceId}
                    onFocus={() => {
                      if (redeemError) setRedeemError('');
                    }}
                    onChange={(e) => {
                      setRedeemWorkspaceId(e.target.value);
                      if (redeemError) setRedeemError('');
                    }}
                    placeholder="Workspace reference from your invite"
                    className="tabular-mono w-full rounded-md border border-line bg-[var(--input-bg)] px-3 py-2 text-xs text-ink placeholder:text-muted-subtle focus:border-accent focus:outline-none"
                  />
                </div>

                <div>
                  <label
                    htmlFor="redeem-token"
                    className="mb-1.5 block text-xs font-medium text-ink"
                  >
                    Invitation code
                  </label>
                  <input
                    id="redeem-token"
                    type="text"
                    value={redeemToken}
                    onFocus={() => {
                      if (redeemError) setRedeemError('');
                    }}
                    onChange={(e) => {
                      setRedeemToken(e.target.value);
                      if (redeemError) setRedeemError('');
                    }}
                    placeholder="Paste single-use invitation code"
                    className="tabular-mono w-full rounded-md border border-line bg-[var(--input-bg)] px-3 py-2 text-xs text-ink placeholder:text-muted-subtle focus:border-accent focus:outline-none"
                  />
                </div>

                <div className="flex items-center justify-end gap-2.5 pt-2">
                  <button
                    type="button"
                    disabled={redeeming}
                    onClick={() => setRedeemModalOpen(false)}
                    className="rounded-md border border-line bg-surface-2 px-4 py-2 text-xs font-medium text-ink transition-colors hover:border-line-strong"
                  >
                    Cancel
                  </button>
                  <button
                    type="submit"
                    disabled={redeeming}
                    className="inline-flex items-center justify-center gap-2 rounded-md bg-action px-4 py-2 text-xs font-semibold text-action-ink transition-colors hover:bg-action-hover disabled:opacity-60"
                  >
                    {redeeming ? (
                      <>
                        <Loader2 size={14} className="animate-spin" />
                        <span>Activating…</span>
                      </>
                    ) : (
                      <>
                        <CheckCircle2 size={14} />
                        <span>Accept invitation</span>
                      </>
                    )}
                  </button>
                </div>
              </form>
            </motion.div>
          </motion.div>
        )}
      </AnimatePresence>
    </MotionPage>
  );
}
