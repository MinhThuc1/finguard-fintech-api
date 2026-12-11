import {
  AlertTriangle,
  Building2,
  Check,
  ChevronDown,
  CreditCard,
  FlaskConical,
  LayoutGrid,
  LogOut,
  Moon,
  PanelLeftClose,
  PanelLeftOpen,
  PlugZap,
  Plus,
  Radio,
  Sun,
  User,
  Users,
  X,
} from 'lucide-react';
import { AnimatePresence, motion } from 'motion/react';
import { useEffect, useRef, useState } from 'react';
import { NavLink, Outlet, useLocation, useNavigate } from 'react-router-dom';
import { v1Logout } from '../lib/flowguard-api';
import { getRoleLabel } from '../lib/flowguard-domain';
import { getInitials } from '../lib/format';
import { useAuthStore } from '../store/auth.store';
import { useUiStore } from '../store/ui.store';
import type { EnvironmentMode } from '../types';
import { BrandMark } from './BrandMark';
import { FG_EASE, FG_SPRING } from './MotionPrimitives';
import { RoleIcon } from './RoleIcon';
import { SignOutConfirmModal } from './SignOutConfirmModal';

export { BrandMark };

export function ThemeToggleButton({
  showLabel = false,
  bare = false,
  iconSize = 16,
}: {
  showLabel?: boolean;
  bare?: boolean;
  iconSize?: number;
}) {
  const theme = useUiStore((s) => s.theme);
  const toggleTheme = useUiStore((s) => s.toggleTheme);
  const isDark = theme === 'dark';

  return (
    <motion.button
      type="button"
      whileHover={{ y: -1 }}
      whileTap={{ scale: 0.94 }}
      transition={FG_SPRING}
      onClick={toggleTheme}
      aria-label={isDark ? 'Switch to light theme' : 'Switch to dark theme'}
      title={isDark ? 'Switch to light theme' : 'Switch to dark theme'}
      className={
        bare
          ? `inline-flex items-center justify-center rounded-md text-muted transition-colors hover:bg-[var(--rail-hover)] hover:text-ink ${
              iconSize >= 20 ? 'min-h-11 min-w-11' : 'min-h-9 min-w-9'
            }`
          : 'inline-flex min-h-10 items-center justify-center gap-2 rounded-md border border-line bg-surface-2 px-3 text-xs font-medium whitespace-nowrap text-ink transition-colors hover:border-line-strong hover:bg-surface-3 sm:min-h-9 sm:px-2.5'
      }
    >
      <AnimatePresence mode="wait" initial={false}>
        <motion.span
          key={theme}
          initial={{ opacity: 0, rotate: -24, scale: 0.84 }}
          animate={{ opacity: 1, rotate: 0, scale: 1 }}
          exit={{ opacity: 0, rotate: 24, scale: 0.84 }}
          transition={{ duration: 0.16, ease: FG_EASE }}
          className="inline-flex items-center"
        >
          {isDark ? <Sun size={iconSize} /> : <Moon size={iconSize} />}
        </motion.span>
      </AnimatePresence>
      {showLabel && <span>{isDark ? 'Light' : 'Dark'}</span>}
    </motion.button>
  );
}

export function GlobalToast() {
  const toast = useUiStore((s) => s.toast);

  return (
    <AnimatePresence>
      {toast && (
        <motion.div
          key={toast}
          role="status"
          aria-live="polite"
          initial={{ opacity: 0, y: 16, scale: 0.97 }}
          animate={{ opacity: 1, y: 0, scale: 1 }}
          exit={{ opacity: 0, y: 10, scale: 0.97 }}
          transition={{ duration: 0.2, ease: FG_EASE }}
          className="fixed bottom-20 left-1/2 z-50 -translate-x-1/2 rounded-md border border-line-strong px-4 py-2.5 text-xs font-medium md:bottom-6"
          style={{
            background: 'var(--toast-bg)',
            color: 'var(--toast-ink)',
            boxShadow: 'var(--float-shadow)',
          }}
        >
          {toast}
        </motion.div>
      )}
    </AnimatePresence>
  );
}

const NAV_ITEMS = [
  { to: '/', label: 'Overview', icon: LayoutGrid, match: (p: string) => p === '/' },
  {
    to: '/collections',
    label: 'Collections',
    icon: CreditCard,
    match: (p: string) => p.startsWith('/collections'),
  },
  { to: '/team', label: 'Team', icon: Users, match: (p: string) => p.startsWith('/team') },
  {
    to: '/setup',
    label: 'Setup',
    icon: PlugZap,
    match: (p: string) => p.startsWith('/setup') || p.startsWith('/integrations'),
  },
  {
    to: '/profile',
    label: 'Profile',
    icon: User,
    match: (p: string) => p.startsWith('/profile') || p.startsWith('/account'),
  },
] as const;

export function AppShell() {
  const user = useAuthStore((s) => s.user);
  const refreshToken = useAuthStore((s) => s.refreshToken);
  const activeWorkspaceId = useAuthStore((s) => s.activeWorkspaceId);
  const environmentMode = useAuthStore((s) => s.environmentMode);
  const setActiveWorkspaceId = useAuthStore((s) => s.setActiveWorkspaceId);
  const setEnvironmentMode = useAuthStore((s) => s.setEnvironmentMode);
  const clearSession = useAuthStore((s) => s.clearSession);

  const sidebarCollapsed = useUiStore((s) => s.sidebarCollapsed);
  const toggleSidebarCollapsed = useUiStore((s) => s.toggleSidebarCollapsed);
  const showToast = useUiStore((s) => s.showToast);

  const navigate = useNavigate();
  const location = useLocation();

  const [wsDropdownOpen, setWsDropdownOpen] = useState(false);
  const [confirmLiveOpen, setConfirmLiveOpen] = useState(false);
  const [confirmSignOutOpen, setConfirmSignOutOpen] = useState(false);
  const [signingOut, setSigningOut] = useState(false);
  const dropdownRef = useRef<HTMLDivElement>(null);

  useEffect(() => {
    const handleOutsideClick = (event: MouseEvent) => {
      if (dropdownRef.current && !dropdownRef.current.contains(event.target as Node)) {
        setWsDropdownOpen(false);
      }
    };
    document.addEventListener('mousedown', handleOutsideClick);
    return () => document.removeEventListener('mousedown', handleOutsideClick);
  }, []);

  if (!user) return null;

  const activeMemberships = user.memberships.filter((m) => m.status === 'ACTIVE');
  const activeMembership =
    activeMemberships.find((m) => m.workspaceId === activeWorkspaceId) ??
    activeMemberships[0] ??
    null;
  const isLive = environmentMode === 'LIVE';
  const initials = getInitials(user.fullName);

  const handleRequestMode = (nextMode: EnvironmentMode) => {
    if (nextMode === environmentMode) return;
    if (nextMode === 'LIVE') {
      setConfirmLiveOpen(true);
      return;
    }
    setEnvironmentMode('SANDBOX');
    showToast('Switched to Sandbox mode');
  };

  const confirmSwitchToLive = () => {
    setEnvironmentMode('LIVE');
    setConfirmLiveOpen(false);
    showToast('Switched to Live mode');
  };

  const handleSignOut = async () => {
    if (signingOut) return;
    setSigningOut(true);
    try {
      if (refreshToken) {
        await v1Logout(refreshToken);
      }
    } catch {
      // Clear local session regardless of network outcome
    } finally {
      clearSession(false);
      setSigningOut(false);
      setConfirmSignOutOpen(false);
      showToast('Signed out of FlowGuard');
      navigate('/auth', { replace: true });
    }
  };

  return (
    <div className="min-h-[100svh] bg-bg text-ink md:flex">
      <a
        href="#main-content"
        className="fixed top-3 left-3 z-50 -translate-y-40 rounded-md bg-action px-3.5 py-2.5 text-sm font-semibold text-action-ink transition-transform focus:translate-y-0"
      >
        Skip to main content
      </a>

      {/* Desktop Collapsible Architectural Sidebar */}
      <aside
        aria-label="Primary navigation"
        data-collapsed={sidebarCollapsed ? 'true' : 'false'}
        className={`sticky top-0 hidden h-[100svh] shrink-0 flex-col overflow-x-hidden overflow-y-auto border-r border-line bg-rail transition-[width,background-color] duration-200 ease-out md:flex ${
          sidebarCollapsed ? 'w-[72px]' : 'w-[256px]'
        }`}
      >
        {/* Top Brand + Collapse/Expand */}
        <div
          className={`flex border-b border-line ${
            sidebarCollapsed
              ? 'flex-col items-center gap-2.5 px-2 py-4'
              : 'items-center justify-between gap-2 px-5 py-4'
          }`}
        >
          <button
            type="button"
            onClick={() => navigate('/')}
            title="FlowGuard Overview"
            aria-label="FlowGuard Overview"
            className="inline-flex items-center gap-2.5 text-lg font-semibold tracking-tight text-ink transition-opacity hover:opacity-85"
          >
            <BrandMark />
            {!sidebarCollapsed && <span>FlowGuard</span>}
          </button>

          <div className="flex items-center gap-1">
            <motion.button
              type="button"
              whileTap={{ scale: 0.92 }}
              transition={FG_SPRING}
              onClick={toggleSidebarCollapsed}
              aria-expanded={!sidebarCollapsed}
              aria-label={sidebarCollapsed ? 'Expand sidebar' : 'Collapse sidebar'}
              title={sidebarCollapsed ? 'Expand sidebar' : 'Collapse sidebar'}
              className="inline-flex min-h-9 min-w-9 items-center justify-center rounded-md text-muted transition-colors hover:bg-[var(--rail-hover)] hover:text-ink"
            >
              {sidebarCollapsed ? <PanelLeftOpen size={17} /> : <PanelLeftClose size={17} />}
            </motion.button>
          </div>
        </div>

        {/* Workspace Switcher */}
        <div ref={dropdownRef} className="relative border-b border-line">
          {sidebarCollapsed ? (
            <button
              type="button"
              onClick={() => navigate('/')}
              title={activeMembership ? activeMembership.workspace.name : 'Create a workspace'}
              aria-label="Active workspace"
              className="flex min-h-13 w-full items-center justify-center text-accent transition-colors hover:bg-[var(--rail-hover)]"
            >
              <Building2 size={18} />
            </button>
          ) : (
            <div className="px-4 py-3.5">
              <button
                type="button"
                onClick={() => setWsDropdownOpen((v) => !v)}
                aria-expanded={wsDropdownOpen}
                className="flex w-full items-center justify-between gap-2 rounded-md border border-line bg-surface px-3 py-2 text-left transition-colors hover:border-line-strong"
              >
                <div className="min-w-0">
                  <div className="text-[10px] font-medium tracking-[0.08em] text-muted-subtle uppercase">
                    Workspace
                  </div>
                  <div className="truncate text-sm font-semibold text-ink">
                    {activeMembership ? activeMembership.workspace.name : 'No workspace yet'}
                  </div>
                </div>
                <ChevronDown
                  size={15}
                  className={`shrink-0 text-muted transition-transform ${
                    wsDropdownOpen ? 'rotate-180' : ''
                  }`}
                />
              </button>

              {activeMembership && (
                <div
                  aria-label="Your workspace roles"
                  className="mt-2.5 flex flex-wrap items-center gap-2.5 px-1"
                >
                  {activeMembership.roles.map((role) => (
                    <span
                      key={role}
                      title={getRoleLabel(role)}
                      aria-label={getRoleLabel(role)}
                      className="inline-flex items-center text-accent"
                    >
                      <RoleIcon role={role} size={15} />
                    </span>
                  ))}
                </div>
              )}

              <AnimatePresence>
                {wsDropdownOpen && (
                  <motion.div
                    initial={{ opacity: 0, y: -6 }}
                    animate={{ opacity: 1, y: 0 }}
                    exit={{ opacity: 0, y: -6 }}
                    transition={{ duration: 0.16, ease: FG_EASE }}
                    className="mt-2 rounded-md border border-line-strong bg-surface p-1.5"
                    style={{ boxShadow: 'var(--float-shadow)' }}
                  >
                    {activeMemberships.length === 0 ? (
                      <div className="px-2.5 py-2 text-xs text-muted">
                        Create your first workspace to get started.
                      </div>
                    ) : (
                      activeMemberships.map((m) => {
                        const selected = m.workspaceId === activeMembership?.workspaceId;
                        return (
                          <button
                            key={m.id}
                            type="button"
                            onClick={() => {
                              setActiveWorkspaceId(m.workspaceId);
                              setWsDropdownOpen(false);
                              showToast(`Switched to ${m.workspace.name}`);
                            }}
                            className={`flex w-full items-center justify-between gap-2 rounded px-2.5 py-2 text-left text-xs transition-colors ${
                              selected
                                ? 'bg-[var(--rail-active)] font-semibold text-ink'
                                : 'text-muted hover:bg-[var(--rail-hover)] hover:text-ink'
                            }`}
                          >
                            <span className="truncate">{m.workspace.name}</span>
                            {selected && <Check size={14} className="shrink-0 text-accent" />}
                          </button>
                        );
                      })
                    )}
                    <div className="my-1 border-t border-line" />
                    <button
                      type="button"
                      onClick={() => {
                        setWsDropdownOpen(false);
                        navigate('/?newWorkspace=1');
                      }}
                      className="flex w-full items-center gap-2 rounded px-2.5 py-2 text-xs font-medium text-accent transition-colors hover:bg-[var(--rail-hover)]"
                    >
                      <Plus size={14} />
                      <span>New workspace</span>
                    </button>
                  </motion.div>
                )}
              </AnimatePresence>
            </div>
          )}
        </div>

        {/* Mode Switcher (Sandbox vs Live) */}
        <div className="border-b border-line px-3 py-3">
          {sidebarCollapsed ? (
            <button
              type="button"
              onClick={() => handleRequestMode(isLive ? 'SANDBOX' : 'LIVE')}
              title={isLive ? 'Live Mode (click for Sandbox)' : 'Sandbox Mode (click for Live)'}
              aria-label={isLive ? 'Live Mode' : 'Sandbox Mode'}
              className={`flex min-h-10 w-full items-center justify-center rounded-md transition-colors hover:bg-[var(--rail-hover)] ${
                isLive ? 'text-danger' : 'text-warning'
              }`}
            >
              {isLive ? <Radio size={17} /> : <FlaskConical size={17} />}
            </button>
          ) : (
            <div className="px-1">
              <div className="mb-1.5 text-[10px] font-medium tracking-[0.08em] text-muted-subtle uppercase">
                Environment
              </div>
              <div
                role="group"
                aria-label="Environment mode"
                className="grid grid-cols-2 gap-1 rounded-md border border-line bg-surface p-1"
              >
                <button
                  type="button"
                  onClick={() => handleRequestMode('SANDBOX')}
                  className={`inline-flex items-center justify-center gap-1.5 rounded py-1.5 text-xs font-medium transition-colors ${
                    !isLive
                      ? 'bg-warning-soft text-warning'
                      : 'text-muted hover:text-ink'
                  }`}
                >
                  <FlaskConical size={13} />
                  <span>Sandbox</span>
                </button>
                <button
                  type="button"
                  onClick={() => handleRequestMode('LIVE')}
                  className={`inline-flex items-center justify-center gap-1.5 rounded py-1.5 text-xs font-medium transition-colors ${
                    isLive
                      ? 'bg-danger-soft text-danger'
                      : 'text-muted hover:text-ink'
                  }`}
                >
                  <Radio size={13} />
                  <span>Live</span>
                </button>
              </div>
            </div>
          )}
        </div>

        {/* Navigation Links */}
        <nav className="flex flex-1 flex-col gap-1 px-3 py-4">
          {NAV_ITEMS.map(({ to, label, icon: Icon, match }) => {
            const active = match(location.pathname);
            return (
              <NavLink
                key={to}
                to={to}
                title={sidebarCollapsed ? label : undefined}
                aria-label={label}
                className={`group flex items-center rounded-md text-sm font-medium transition-colors ${
                  sidebarCollapsed
                    ? 'min-h-11 justify-center px-0'
                    : 'min-h-10 gap-3 px-3'
                } ${
                  active
                    ? 'bg-[var(--rail-active)] text-ink'
                    : 'text-muted hover:bg-[var(--rail-hover)] hover:text-ink'
                }`}
              >
                <Icon
                  size={17}
                  className={active ? 'text-accent' : 'text-muted group-hover:text-ink'}
                />
                {!sidebarCollapsed && <span>{label}</span>}
              </NavLink>
            );
          })}
        </nav>

        {/* Bottom User Profile & Sign Out */}
        <div className="border-t border-line p-3">
          {sidebarCollapsed ? (
            <div className="flex flex-col items-center gap-2">
              <ThemeToggleButton bare iconSize={16} />
              <button
                type="button"
                onClick={() => setConfirmSignOutOpen(true)}
                disabled={signingOut}
                title="Sign out"
                aria-label="Sign out"
                className="inline-flex min-h-10 min-w-10 items-center justify-center rounded-md text-muted transition-colors hover:bg-[var(--rail-hover)] hover:text-danger"
              >
                <LogOut size={17} />
              </button>
            </div>
          ) : (
            <div className="flex items-center justify-between gap-2 px-2 py-1">
              <div className="flex min-w-0 items-center gap-2.5">
                <span className="tabular-mono text-xs font-semibold text-accent">{initials}</span>
                <div className="min-w-0">
                  <div className="truncate text-xs font-semibold text-ink">{user.fullName}</div>
                  <div className="truncate text-[11px] text-muted">{user.email}</div>
                </div>
              </div>
              <button
                type="button"
                onClick={() => setConfirmSignOutOpen(true)}
                disabled={signingOut}
                title="Sign out"
                aria-label="Sign out"
                className="inline-flex min-h-8 min-w-8 shrink-0 items-center justify-center rounded-md text-muted transition-colors hover:bg-[var(--rail-hover)] hover:text-danger"
              >
                <LogOut size={15} />
              </button>
            </div>
          )}
        </div>
      </aside>

      {/* Main Content Area */}
      <div className="flex min-w-0 flex-1 flex-col">
        {/* Mobile Top Bar */}
        <header className="sticky top-0 z-30 flex items-center justify-between gap-3 border-b border-line bg-surface/95 px-4 py-3 backdrop-blur md:hidden">
          <button
            type="button"
            onClick={() => navigate('/')}
            className="inline-flex items-center gap-2 text-base font-semibold tracking-tight text-ink"
          >
            <BrandMark size={20} />
            <span>FlowGuard</span>
          </button>

          <div className="flex items-center gap-2">
            <button
              type="button"
              onClick={() => handleRequestMode(isLive ? 'SANDBOX' : 'LIVE')}
              className={`inline-flex items-center gap-1.5 rounded-md border px-2.5 py-1 text-xs font-medium ${
                isLive
                  ? 'border-danger-line bg-danger-soft text-danger'
                  : 'border-warning-line bg-warning-soft text-warning'
              }`}
            >
              {isLive ? <Radio size={13} /> : <FlaskConical size={13} />}
              <span>{isLive ? 'Live' : 'Sandbox'}</span>
            </button>
            <ThemeToggleButton bare iconSize={18} />
          </div>
        </header>

        {/* Persistent Environment Indicator Strip */}
        <div
          role="region"
          aria-label="Current environment mode"
          className={`flex flex-wrap items-center justify-between gap-2 border-b px-4 py-2 text-xs md:px-8 ${
            isLive
              ? 'border-danger-line bg-danger-soft text-danger'
              : 'border-warning-line bg-warning-soft text-warning'
          }`}
        >
          <div className="flex items-center gap-2 font-medium">
            {isLive ? <Radio size={14} /> : <FlaskConical size={14} />}
            <span>
              {isLive
                ? 'Live Mode — Connected to real bank accounts. Money moved here is real.'
                : 'Sandbox Mode — Test payments only. No real money moves here.'}
            </span>
          </div>
          {activeMembership && (
            <span className="text-[11px] opacity-85">
              Workspace: <strong>{activeMembership.workspace.name}</strong>
            </span>
          )}
        </div>

        {/* Main Page Outlet */}
        <main
          id="main-content"
          className="mx-auto w-full max-w-[1160px] flex-1 px-4 pt-6 pb-24 md:px-8 md:py-8"
        >
          <Outlet />
        </main>
      </div>

      {/* Mobile Bottom Navigation */}
      <nav
        aria-label="Mobile navigation"
        className="fixed inset-x-0 bottom-0 z-30 grid grid-cols-5 border-t border-line md:hidden"
        style={{ background: 'var(--bottom-nav-bg)', backdropFilter: 'blur(12px)' }}
      >
        {NAV_ITEMS.map(({ to, label, icon: Icon, match }) => {
          const active = match(location.pathname);
          return (
            <NavLink
              key={to}
              to={to}
              className={`flex flex-col items-center justify-center gap-1 py-2.5 text-[11px] font-medium transition-colors ${
                active ? 'text-accent' : 'text-muted'
              }`}
            >
              <Icon size={18} />
              <span>{label}</span>
            </NavLink>
          );
        })}
      </nav>

      {/* Switch to Live Confirmation Modal */}
      <AnimatePresence>
        {confirmLiveOpen && (
          <motion.div
            initial={{ opacity: 0 }}
            animate={{ opacity: 1 }}
            exit={{ opacity: 0 }}
            className="fixed inset-0 z-50 grid place-items-center bg-black/60 p-4 backdrop-blur-xs"
          >
            <motion.div
              role="dialog"
              aria-modal="true"
              aria-labelledby="confirm-live-title"
              initial={{ opacity: 0, y: 12, scale: 0.98 }}
              animate={{ opacity: 1, y: 0, scale: 1 }}
              exit={{ opacity: 0, y: 8, scale: 0.98 }}
              transition={{ duration: 0.18, ease: FG_EASE }}
              className="w-full max-w-md rounded-lg border border-line-strong bg-surface p-6"
              style={{ boxShadow: 'var(--float-shadow)' }}
            >
              <div className="flex items-start justify-between gap-3">
                <div className="flex items-center gap-2.5">
                  <AlertTriangle size={20} className="shrink-0 text-danger" />
                  <h2 id="confirm-live-title" className="text-base font-semibold text-ink">
                    Switch to Live mode?
                  </h2>
                </div>
                <button
                  type="button"
                  onClick={() => setConfirmLiveOpen(false)}
                  aria-label="Close dialog"
                  className="text-muted transition-colors hover:text-ink"
                >
                  <X size={18} />
                </button>
              </div>
              <p className="mt-3 text-sm leading-relaxed text-muted">
                Live mode connects to real bank accounts and real payments. Sandbox test records
                remain completely separate and will not appear in Live mode.
              </p>
              <div className="mt-5 flex justify-end gap-2.5">
                <button
                  type="button"
                  onClick={() => setConfirmLiveOpen(false)}
                  className="rounded-md border border-line bg-surface-2 px-4 py-2 text-xs font-medium text-ink transition-colors hover:border-line-strong"
                >
                  Stay in Sandbox
                </button>
                <button
                  type="button"
                  onClick={confirmSwitchToLive}
                  className="rounded-md border border-danger-line bg-danger-soft px-4 py-2 text-xs font-semibold text-danger transition-colors hover:opacity-90"
                >
                  Switch to Live
                </button>
              </div>
            </motion.div>
          </motion.div>
        )}
      </AnimatePresence>

      {/* Sign-Out Warning Dialog */}
      <SignOutConfirmModal
        open={confirmSignOutOpen}
        signingOut={signingOut}
        userEmail={user.email}
        onCancel={() => setConfirmSignOutOpen(false)}
        onConfirm={() => void handleSignOut()}
      />
    </div>
  );
}
