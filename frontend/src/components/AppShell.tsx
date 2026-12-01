import {
  Activity,
  AlertCircle,
  Home,
  LogOut,
  Moon,
  PanelLeftClose,
  PanelLeftOpen,
  PlusCircle,
  QrCode,
  ScanLine,
  Send,
  Shield,
  Sun,
  User,
  Wallet,
} from 'lucide-react';
import { AnimatePresence, motion } from 'motion/react';
import { useEffect, useState } from 'react';
import { NavLink, Outlet, useLocation, useNavigate } from 'react-router-dom';
import { formatVnd, getInitials, getJwtSecondsRemaining } from '../lib/format';
import { useAuthStore } from '../store/auth.store';
import { useUiStore } from '../store/ui.store';
import { BrandMark } from './BrandMark';
import { FG_EASE, FG_SPRING } from './MotionPrimitives';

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
          ? `inline-flex items-center justify-center rounded-lg text-muted transition-colors hover:bg-[var(--rail-hover)] hover:text-ink ${
              iconSize >= 20 ? 'min-h-11 min-w-11' : 'min-h-9 min-w-9'
            }`
          : 'inline-flex min-h-11 items-center justify-center gap-2 rounded-lg border border-line bg-surface-2 px-3 text-xs font-medium whitespace-nowrap text-ink transition-colors hover:border-line-strong hover:bg-surface-3 sm:min-h-9 sm:px-2.5'
      }
    >
      <AnimatePresence mode="wait" initial={false}>
        <motion.span
          key={theme}
          initial={{ opacity: 0, rotate: -28, scale: 0.8 }}
          animate={{ opacity: 1, rotate: 0, scale: 1 }}
          exit={{ opacity: 0, rotate: 28, scale: 0.8 }}
          transition={{ duration: 0.18, ease: FG_EASE }}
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
          initial={{ opacity: 0, y: 18, scale: 0.96 }}
          animate={{ opacity: 1, y: 0, scale: 1 }}
          exit={{ opacity: 0, y: 12, scale: 0.96 }}
          transition={{ duration: 0.22, ease: FG_EASE }}
          className="fixed bottom-22 left-1/2 z-50 -translate-x-1/2 rounded-full border border-line-strong px-4 py-2.5 text-xs font-medium md:bottom-6"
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

const PRIMARY_NAV_ITEMS = [
  { to: '/', label: 'Home', icon: Home, match: (p: string) => p === '/' },
  { to: '/transfer', label: 'Transfer', icon: Send, match: (p: string) => p.startsWith('/transfer') },
  { to: '/qr/scan', label: 'Scan QR', icon: ScanLine, match: (p: string) => p.startsWith('/qr/scan') },
  { to: '/activity', label: 'Activity', icon: Activity, match: (p: string) => p.startsWith('/activity') },
  {
    to: '/me',
    label: 'Me',
    icon: User,
    match: (p: string) => p.startsWith('/me') || p.startsWith('/security'),
  },
] as const;

export function AppShell() {
  const user = useAuthStore((s) => s.user);
  const accessToken = useAuthStore((s) => s.accessToken);
  const clearSession = useAuthStore((s) => s.clearSession);
  const hideBalance = useUiStore((s) => s.hideBalance);
  const sidebarCollapsed = useUiStore((s) => s.sidebarCollapsed);
  const toggleSidebarCollapsed = useUiStore((s) => s.toggleSidebarCollapsed);
  const showToast = useUiStore((s) => s.showToast);
  const navigate = useNavigate();
  const location = useLocation();
  const [secondsLeft, setSecondsLeft] = useState<number | null>(() =>
    getJwtSecondsRemaining(accessToken),
  );

  useEffect(() => {
    const check = () => {
      const rem = getJwtSecondsRemaining(accessToken);
      setSecondsLeft(rem);
      if (rem !== null && rem <= 0) {
        clearSession(true);
      }
    };
    check();
    const timer = window.setInterval(check, 15_000);
    return () => window.clearInterval(timer);
  }, [accessToken, clearSession]);

  if (!user) return null;

  const isFrozen = user.wallet?.status === 'FROZEN';
  const isExpiringSoon = secondsLeft !== null && secondsLeft > 0 && secondsLeft <= 300;
  const isAdmin = user.role === 'ADMIN';
  const initials = getInitials(user.fullName);
  const balanceText = hideBalance ? '•••••• VND' : formatVnd(user.wallet?.balance);

  const handleSignOut = () => {
    clearSession(false);
    showToast('Signed out of FinGuard');
    navigate('/auth', { replace: true });
  };

  return (
    <div className="min-h-[100svh] md:flex">
      <a
        href="#main-content"
        className="fixed top-3 left-3 z-50 -translate-y-40 rounded-lg bg-action px-3.5 py-2.5 text-sm font-semibold text-action-ink transition-transform focus:translate-y-0"
      >
        Skip to main content
      </a>

      {/* Desktop Collapsible Architectural Ledger Rail (256px Expanded <-> 72px Clickable Icon Rail) */}
      <aside
        aria-label="Primary navigation"
        data-collapsed={sidebarCollapsed ? 'true' : 'false'}
        className={`sticky top-0 hidden h-[100svh] shrink-0 flex-col overflow-x-hidden overflow-y-auto border-r border-line bg-rail transition-[width,background-color] duration-200 ease-out md:flex ${
          sidebarCollapsed ? 'w-[72px]' : 'w-[256px]'
        }`}
      >
        {/* Top Brand + Collapse/Expand Toggle */}
        <div
          className={`flex border-b border-line ${
            sidebarCollapsed
              ? 'flex-col items-center gap-2.5 px-2 py-4'
              : 'items-center justify-between gap-2 px-5 py-4.5'
          }`}
        >
          <button
            type="button"
            onClick={() => navigate('/')}
            title="FinGuard Home"
            aria-label="FinGuard Home"
            className="inline-flex items-center gap-2.5 text-lg font-semibold tracking-tight text-ink transition-opacity hover:opacity-85"
          >
            <BrandMark />
            {!sidebarCollapsed && <span>FinGuard</span>}
          </button>

          <div className="flex items-center gap-1">
            {!sidebarCollapsed && <ThemeToggleButton bare />}
            <motion.button
              type="button"
              whileTap={{ scale: 0.92 }}
              transition={FG_SPRING}
              onClick={toggleSidebarCollapsed}
              aria-expanded={!sidebarCollapsed}
              aria-label={sidebarCollapsed ? 'Expand sidebar' : 'Collapse sidebar'}
              title={sidebarCollapsed ? 'Expand sidebar' : 'Collapse sidebar'}
              className="inline-flex min-h-9 min-w-9 items-center justify-center rounded-lg text-muted transition-colors hover:bg-[var(--rail-hover)] hover:text-ink"
            >
              {sidebarCollapsed ? <PanelLeftOpen size={17} /> : <PanelLeftClose size={17} />}
            </motion.button>
          </div>
        </div>

        {/* Live Balance Readout */}
        {sidebarCollapsed ? (
          <motion.button
            type="button"
            whileTap={{ scale: 0.94 }}
            onClick={() => navigate('/')}
            aria-label={`Wallet balance: ${balanceText}`}
            title={`Balance: ${balanceText} (${isFrozen ? 'Frozen' : 'Active'})`}
            className="relative flex min-h-13 w-full items-center justify-center border-b border-line text-accent transition-colors hover:bg-[var(--rail-hover)]"
          >
            <Wallet size={19} />
            <span
              className={`absolute top-2.5 right-4 h-1.5 w-1.5 rounded-full ${
                isFrozen ? 'bg-danger' : 'bg-success'
              }`}
              aria-hidden="true"
            />
          </motion.button>
        ) : (
          <motion.button
            type="button"
            whileTap={{ scale: 0.99 }}
            onClick={() => navigate('/')}
            aria-label="Wallet balance summary"
            className="flex w-full flex-col gap-2 border-b border-line px-5 py-4 text-left transition-colors hover:bg-[var(--rail-hover)]"
          >
            <div className="tabular-mono flex items-center justify-between gap-2 text-[10px] tracking-[0.08em] text-muted-subtle uppercase">
              <span>Your Balance</span>
              <span
                className={`inline-flex items-center gap-1.5 font-medium ${isFrozen ? 'text-danger' : 'text-success'}`}
              >
                <span
                  className={`h-1.5 w-1.5 rounded-[1px] ${isFrozen ? 'bg-danger' : 'bg-success'}`}
                  aria-hidden="true"
                />
                {isFrozen ? 'Frozen' : 'Active'}
              </span>
            </div>
            <div className="tabular-mono truncate text-lg font-medium tracking-tight text-ink">
              {balanceText}
            </div>
            <div className="relative h-0.5 w-full overflow-hidden bg-line" aria-hidden="true">
              <span
                className={`absolute inset-y-0 left-0 w-full transition-colors duration-300 ${isFrozen ? 'bg-danger' : 'bg-success'}`}
              />
            </div>
          </motion.button>
        )}

        {/* Primary 5-Destination Navigation with Sliding Spring Indicator */}
        <nav className="flex flex-1 flex-col gap-0.5 py-3.5">
          {!sidebarCollapsed && (
            <div className="tabular-mono flex items-center gap-2 px-5 pt-2 pb-1.5 text-[10px] tracking-[0.12em] text-muted-subtle uppercase">
              <span>Wallet</span>
              <span className="h-px flex-1 bg-line" />
            </div>
          )}

          {PRIMARY_NAV_ITEMS.map(({ to, label, icon: Icon, match }) => {
            const isActive = match(location.pathname);
            return (
              <NavLink
                key={to}
                to={to}
                title={sidebarCollapsed ? label : undefined}
                aria-label={label}
                className={`relative flex min-h-11 w-full items-center text-sm font-medium whitespace-nowrap transition-colors hover:bg-[var(--rail-hover)] ${
                  sidebarCollapsed ? 'justify-center px-0' : 'gap-3 px-5'
                }`}
              >
                {isActive && (
                  <motion.span
                    layoutId="rail-active-wash"
                    transition={FG_SPRING}
                    className="pointer-events-none absolute inset-0 bg-[var(--rail-active)]"
                  />
                )}
                {isActive && (
                  <motion.span
                    layoutId="rail-active-bar"
                    transition={FG_SPRING}
                    className="pointer-events-none absolute top-2 bottom-2 left-0 w-0.5 bg-accent"
                  />
                )}
                <Icon
                  size={sidebarCollapsed ? 19 : 17}
                  className={`relative z-10 shrink-0 transition-colors ${
                    isActive ? 'text-accent' : 'text-muted-subtle'
                  }`}
                />
                {!sidebarCollapsed && (
                  <span
                    className={`relative z-10 flex-1 truncate transition-colors ${
                      isActive ? 'font-semibold text-ink' : 'text-muted hover:text-ink'
                    }`}
                  >
                    {label}
                  </span>
                )}
              </NavLink>
            );
          })}

          {isAdmin && (
            <>
              {!sidebarCollapsed && (
                <div className="tabular-mono mt-3 flex items-center gap-2 px-5 pt-2 pb-1.5 text-[10px] tracking-[0.12em] text-muted-subtle uppercase">
                  <span>Operations</span>
                  <span className="h-px flex-1 bg-line" />
                </div>
              )}
              <button
                type="button"
                disabled
                title="Admin Console is coming soon"
                aria-label="Admin Console (Coming soon)"
                className={`flex min-h-10 w-full items-center text-sm font-medium text-muted-subtle opacity-60 ${
                  sidebarCollapsed ? 'justify-center px-0' : 'gap-3 px-5 text-left'
                }`}
              >
                <Shield size={sidebarCollapsed ? 18 : 16} className="shrink-0" />
                {!sidebarCollapsed && (
                  <>
                    <span className="flex-1 truncate">Admin Console</span>
                    <span className="tabular-mono rounded border border-line px-1.5 py-0.5 text-[9px] uppercase">
                      Soon
                    </span>
                  </>
                )}
              </button>
            </>
          )}
        </nav>

        {/* Quick Actions: Top Up & My QR */}
        <div
          className={
            sidebarCollapsed
              ? 'flex flex-col border-y border-line'
              : 'grid grid-cols-2 border-y border-line'
          }
        >
          <motion.button
            type="button"
            whileTap={{ scale: 0.96 }}
            onClick={() => navigate('/top-up')}
            title="Top Up Wallet"
            aria-label="Top Up Wallet"
            className={`tabular-mono flex min-h-11 items-center justify-center gap-1.5 px-2 text-[11px] font-medium uppercase transition-colors hover:bg-[var(--rail-hover)] hover:text-accent ${
              location.pathname.startsWith('/top-up')
                ? 'bg-[var(--rail-active)] text-accent'
                : 'text-muted'
            }`}
          >
            <PlusCircle size={sidebarCollapsed ? 18 : 14} />
            {!sidebarCollapsed && <span>Top Up</span>}
          </motion.button>
          <motion.button
            type="button"
            whileTap={{ scale: 0.96 }}
            onClick={() => navigate('/qr/receive')}
            title="My Receive QR"
            aria-label="My Receive QR"
            className={`tabular-mono flex min-h-11 items-center justify-center gap-1.5 px-2 text-[11px] font-medium uppercase transition-colors hover:bg-[var(--rail-hover)] hover:text-accent ${
              sidebarCollapsed ? 'border-t border-line' : 'border-l border-line'
            } ${
              location.pathname === '/qr/receive'
                ? 'bg-[var(--rail-active)] text-accent'
                : 'text-muted'
            }`}
          >
            <QrCode size={sidebarCollapsed ? 18 : 14} />
            {!sidebarCollapsed && <span>My QR</span>}
          </motion.button>
        </div>

        {/* Operator Sign-Off Footer */}
        <div
          className={
            sidebarCollapsed
              ? 'flex flex-col items-center gap-1.5 py-3'
              : 'flex items-center gap-2.5 px-4 py-3.5 pl-5'
          }
        >
          {sidebarCollapsed && <ThemeToggleButton bare />}

          <button
            type="button"
            onClick={() => navigate('/me')}
            title={`${user.fullName} (${user.email})`}
            aria-label="Open Me profile"
            className={`flex items-center transition-opacity hover:opacity-85 ${
              sidebarCollapsed ? 'justify-center p-1' : 'min-w-0 flex-1 gap-2.5 text-left'
            }`}
          >
            <span
              aria-hidden="true"
              className="tabular-mono inline-grid h-8 w-8 shrink-0 place-items-center rounded-lg border border-accent-line bg-accent-soft text-[11px] font-semibold text-accent"
            >
              {initials}
            </span>
            {!sidebarCollapsed && (
              <div className="min-w-0 flex-1">
                <div className="truncate text-[13px] font-semibold text-ink">{user.fullName}</div>
                <div className="tabular-mono truncate text-[11px] text-muted-subtle">
                  {user.email}
                </div>
              </div>
            )}
          </button>

          <motion.button
            type="button"
            whileHover={{ scale: 1.06 }}
            whileTap={{ scale: 0.94 }}
            onClick={handleSignOut}
            aria-label="Sign out"
            title="Sign out"
            className="inline-flex h-8.5 w-8.5 shrink-0 items-center justify-center rounded-lg text-muted-subtle transition-colors hover:bg-danger-soft hover:text-danger"
          >
            <LogOut size={16} />
          </motion.button>
        </div>
      </aside>

      {/* Main Workspace */}
      <div className="flex min-w-0 flex-1 flex-col pb-24 md:pb-12">
        <AnimatePresence>
          {isExpiringSoon && secondsLeft !== null && (
            <motion.div
              key="jwt-expiring"
              initial={{ opacity: 0, y: -10 }}
              animate={{ opacity: 1, y: 0 }}
              exit={{ opacity: 0, y: -10 }}
              transition={{ duration: 0.24, ease: FG_EASE }}
              className="mx-auto w-full max-w-[1080px] px-4 pt-4 md:px-7"
            >
              <div
                role="alert"
                className="flex flex-wrap items-center justify-between gap-3 rounded-xl border border-warning-line bg-warning-soft px-4 py-3 text-xs leading-relaxed md:text-sm"
                style={{ color: 'var(--warning-ink)' }}
              >
                <div className="flex items-start gap-2.5">
                  <AlertCircle size={17} className="mt-0.5 shrink-0 text-warning" />
                  <span>
                    <strong>Session expiring soon:</strong> You will be signed out in{' '}
                    <span className="tabular-mono font-semibold">
                      {Math.floor(secondsLeft / 60)}m {secondsLeft % 60}s
                    </span>
                    . Sign in again to keep working.
                  </span>
                </div>
                <button
                  type="button"
                  onClick={handleSignOut}
                  className="inline-flex min-h-9 items-center rounded-lg border border-warning-line bg-surface px-3 text-xs font-semibold whitespace-nowrap text-ink transition hover:bg-surface-2"
                >
                  Sign In Again
                </button>
              </div>
            </motion.div>
          )}
        </AnimatePresence>

        <AnimatePresence>
          {isFrozen && (
            <motion.div
              initial={{ opacity: 0, y: -10 }}
              animate={{ opacity: 1, y: 0 }}
              exit={{ opacity: 0, y: -10 }}
              transition={{ duration: 0.24, ease: FG_EASE }}
              className="mx-auto w-full max-w-[1080px] px-4 pt-4 md:px-7"
            >
              <div
                role="alert"
                className="flex items-start gap-2.5 rounded-xl border border-danger-line bg-danger-soft px-4 py-3 text-xs leading-relaxed md:text-sm"
                style={{ color: 'var(--danger-ink)' }}
              >
                <AlertCircle size={17} className="mt-0.5 shrink-0 text-danger" />
                <span>
                  <strong>Wallet Frozen:</strong> Your wallet is currently frozen. You can view your
                  balance, Receive QR, and Activity, while money-moving actions are disabled.
                </span>
              </div>
            </motion.div>
          )}
        </AnimatePresence>

        <main id="main-content" className="flex-1">
          <Outlet />
        </main>
      </div>

      {/* MoMo-Style 5-Tab Sticky Mobile Bottom Navigation (Bare Icons · ADR-014) */}
      <nav
        aria-label="Mobile navigation"
        className="fixed inset-x-0 bottom-0 z-40 grid h-17 grid-cols-5 items-center border-t border-line px-1 backdrop-blur-md md:hidden"
        style={{ background: 'var(--bottom-nav-bg)' }}
      >
        {PRIMARY_NAV_ITEMS.map(({ to, label, icon: Icon, match }) => {
          const isActive = match(location.pathname);
          const isCenterScan = to === '/qr/scan';

          if (isCenterScan) {
            return (
              <NavLink
                key={to}
                to={to}
                aria-label="Scan QR"
                className={`relative flex min-h-12 flex-col items-center justify-center gap-1 text-[10px] font-semibold transition-colors ${
                  isActive ? 'text-accent' : 'text-ink'
                }`}
              >
                {isActive && (
                  <motion.span
                    layoutId="mobile-nav-indicator"
                    transition={FG_SPRING}
                    className="absolute top-0 h-0.5 w-7 rounded-full bg-accent"
                  />
                )}
                <motion.span
                  whileTap={{ scale: 0.9 }}
                  transition={FG_SPRING}
                  className="inline-flex text-accent"
                >
                  <Icon size={22} strokeWidth={2.2} />
                </motion.span>
                <span className="truncate">Scan QR</span>
              </NavLink>
            );
          }

          return (
            <NavLink
              key={to}
              to={to}
              className={`relative flex min-h-12 flex-col items-center justify-center gap-1 text-[10px] font-medium transition-colors ${
                isActive ? 'font-semibold text-accent' : 'text-muted'
              }`}
            >
              {isActive && (
                <motion.span
                  layoutId="mobile-nav-indicator"
                  transition={FG_SPRING}
                  className="absolute top-0 h-0.5 w-7 rounded-full bg-accent"
                />
              )}
              <Icon size={18} />
              <span className="truncate">{label}</span>
            </NavLink>
          );
        })}
      </nav>
    </div>
  );
}
