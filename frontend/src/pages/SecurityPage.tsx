import { Check, Copy, Lock, LogOut, Moon, ShieldCheck, Sun } from 'lucide-react';
import { motion } from 'motion/react';
import { useState } from 'react';
import { useNavigate } from 'react-router-dom';
import { FG_SPRING, MotionItem, MotionPage } from '../components/MotionPrimitives';
import { DEFAULT_VND_LIMITS, formatVnd } from '../lib/format';
import { useAuthStore } from '../store/auth.store';
import { useUiStore } from '../store/ui.store';

export function SecurityPage() {
  const user = useAuthStore((s) => s.user);
  const clearSession = useAuthStore((s) => s.clearSession);
  const theme = useUiStore((s) => s.theme);
  const setTheme = useUiStore((s) => s.setTheme);
  const showToast = useUiStore((s) => s.showToast);
  const navigate = useNavigate();

  const [copiedId, setCopiedId] = useState(false);

  if (!user) return null;

  const wallet = user.wallet;
  const isFrozen = wallet?.status === 'FROZEN';

  const handleCopyWalletId = async () => {
    if (!wallet?.id) return;
    try {
      await navigator.clipboard.writeText(wallet.id);
      setCopiedId(true);
      showToast('Wallet ID copied');
      setTimeout(() => setCopiedId(false), 1800);
    } catch {
      showToast('Copy unavailable');
    }
  };

  const handleSignOut = () => {
    clearSession(false);
    showToast('Signed out of FinGuard');
    navigate('/auth', { replace: true });
  };

  return (
    <MotionPage className="mx-auto w-full max-w-[740px] px-4 py-6 md:px-7 md:py-8">
      <MotionItem>
        <header className="mb-6">
          <h1 className="m-0 text-2xl font-semibold tracking-[-0.025em] text-ink">
            Security & Limits
          </h1>
          <p className="mt-1 text-[13px] text-muted">
            Account identity, configured VND transaction bounds, theme preference, and active session.
          </p>
        </header>
      </MotionItem>

      <div className="flex flex-col gap-5">
        {/* 1. Account & Wallet Identity */}
        <MotionItem>
          <section className="fg-card flex flex-col gap-4 p-6">
            <div className="flex items-center justify-between gap-2">
              <h2 className="m-0 text-[15px] font-semibold text-ink">1. Account & Wallet Identity</h2>
              <span className="tabular-mono rounded-full border border-accent-line bg-accent-soft px-2.5 py-0.5 text-[11px] font-medium text-accent uppercase">
                {user.role}
              </span>
            </div>

            <div className="overflow-hidden rounded-xl border border-line bg-bg text-[13px]">
              <div className="flex flex-col items-start gap-1 border-b border-line px-3.5 py-3 sm:flex-row sm:items-center sm:justify-between sm:gap-3">
                <span className="text-muted">Full Name</span>
                <span className="font-medium text-ink">{user.fullName}</span>
              </div>
              <div className="flex flex-col items-start gap-1 border-b border-line px-3.5 py-3 sm:flex-row sm:items-center sm:justify-between sm:gap-3">
                <span className="text-muted">Email</span>
                <span className="tabular-mono font-medium break-all text-ink">{user.email}</span>
              </div>
              <div className="flex flex-col items-start gap-1 border-b border-line px-3.5 py-3 sm:flex-row sm:items-center sm:justify-between sm:gap-3">
                <span className="text-muted">Wallet ID</span>
                <button
                  type="button"
                  onClick={handleCopyWalletId}
                  className="tabular-mono inline-flex items-center gap-1.5 text-left font-medium text-ink transition-colors hover:text-accent sm:text-right"
                >
                  <span className="break-all">{wallet?.id ?? '—'}</span>
                  {copiedId ? (
                    <Check size={14} className="shrink-0 text-success" />
                  ) : (
                    <Copy size={14} className="shrink-0" />
                  )}
                </button>
              </div>
              <div className="flex flex-col items-start gap-1.5 px-3.5 py-3 sm:flex-row sm:items-center sm:justify-between sm:gap-3">
                <span className="text-muted">Wallet Status</span>
                <span
                  className={`tabular-mono rounded-full border px-2.5 py-0.5 text-[11px] font-medium uppercase ${
                    isFrozen
                      ? 'border-danger-line bg-danger-soft text-danger'
                      : 'border-success-line bg-success-soft text-success'
                  }`}
                >
                  {wallet?.status ?? 'ACTIVE'} · {wallet?.currency ?? 'VND'}
                </span>
              </div>
            </div>
          </section>
        </MotionItem>

        {/* 2. Transaction Limits Reference */}
        <MotionItem>
          <section className="fg-card flex flex-col gap-4 p-6">
            <div className="flex flex-wrap items-center justify-between gap-2">
              <h2 className="m-0 text-[15px] font-semibold text-ink">2. VND Transaction Limits</h2>
              <span className="tabular-mono rounded-full border border-line bg-surface-2 px-2.5 py-0.5 text-[10px] font-medium text-muted uppercase">
                ADR-006 Defaults
              </span>
            </div>

            <div className="overflow-hidden rounded-xl border border-line bg-bg text-[13px]">
              <div className="flex flex-col items-start gap-1 border-b border-line px-3.5 py-3 sm:flex-row sm:items-center sm:justify-between sm:gap-3">
                <span className="text-muted">SePay Top-Up Bounds</span>
                <span className="tabular-mono font-medium text-ink">
                  {formatVnd(DEFAULT_VND_LIMITS.topUpMin)} – {formatVnd(DEFAULT_VND_LIMITS.topUpMax)}
                </span>
              </div>
              <div className="flex flex-col items-start gap-1 border-b border-line px-3.5 py-3 sm:flex-row sm:items-center sm:justify-between sm:gap-3">
                <span className="text-muted">P2P Per-Transfer Limit</span>
                <span className="tabular-mono font-medium text-ink">
                  {formatVnd(DEFAULT_VND_LIMITS.transferMin)} –{' '}
                  {formatVnd(DEFAULT_VND_LIMITS.transferMaxPerTx)}
                </span>
              </div>
              <div className="flex flex-col items-start gap-1 px-3.5 py-3 sm:flex-row sm:items-center sm:justify-between sm:gap-3">
                <span className="text-muted">Daily Outgoing Cap (UTC+7)</span>
                <span className="tabular-mono font-medium text-ink">
                  {formatVnd(DEFAULT_VND_LIMITS.transferDailyLimit)}
                </span>
              </div>
            </div>
            <p className="m-0 text-xs text-muted">
              Live daily usage progress will sync automatically once{' '}
              <code className="tabular-mono">GET /wallet</code> is implemented on the backend.
            </p>
          </section>
        </MotionItem>

        {/* 3. Optional 6-Digit Transaction PIN */}
        <MotionItem>
          <section className="fg-card flex flex-col gap-3 p-6">
            <div className="flex flex-wrap items-center justify-between gap-2">
              <div className="flex items-center gap-2">
                <Lock size={16} className="text-accent" />
                <h2 className="m-0 text-[15px] font-semibold text-ink">
                  3. Optional 6-Digit Transaction PIN
                </h2>
              </div>
              <span className="tabular-mono rounded-full border border-line bg-surface-2 px-2.5 py-0.5 text-[10px] font-medium text-muted uppercase">
                Pending BE
              </span>
            </div>
            <p className="m-0 text-xs leading-relaxed text-muted">
              Optional 6-digit PIN enforcement for P2P transfers (with password-based recovery per{' '}
              <code className="tabular-mono">ADR-011</code>) will unlock as soon as{' '}
              <code className="tabular-mono">/security/pin/*</code> endpoints are available.
            </p>
          </section>
        </MotionItem>

        {/* 4. Account Password Change (Pending BE · ADR-013) */}
        <MotionItem>
          <section className="fg-card flex flex-col gap-3 p-6">
            <div className="flex flex-wrap items-center justify-between gap-2">
              <div className="flex items-center gap-2">
                <ShieldCheck size={16} className="text-accent" />
                <h2 className="m-0 text-[15px] font-semibold text-ink">4. Account Password</h2>
              </div>
              <span className="tabular-mono rounded-full border border-line bg-surface-2 px-2.5 py-0.5 text-[10px] font-medium text-muted uppercase">
                Pending BE
              </span>
            </div>
            <p className="m-0 text-xs leading-relaxed text-muted">
              Authenticated password rotation (verifying current password via bcrypt and refreshing
              your Bearer JWT per <code className="tabular-mono">ADR-013</code>) will unlock once{' '}
              <code className="tabular-mono">PATCH /auth/password</code> is added to{' '}
              <code className="tabular-mono">src/auth</code>.
            </p>
          </section>
        </MotionItem>

        {/* 5. Appearance with Sliding Spring Pill */}
        <MotionItem>
          <section className="fg-card flex flex-wrap items-center justify-between gap-4 p-6">
            <div>
              <h2 className="m-0 text-[15px] font-semibold text-ink">5. Appearance</h2>
              <p className="mt-1 mb-0 text-xs text-muted">
                Switch between FinGuard Obsidian Dark (default) and Warm Alabaster Light.
              </p>
            </div>
            <div
              role="radiogroup"
              aria-label="Color theme"
              className="grid w-full grid-cols-2 gap-1 rounded-xl border border-line bg-surface-2 p-1 sm:w-auto"
            >
              {(['dark', 'light'] as const).map((mode) => {
                const checked = theme === mode;
                return (
                  <button
                    key={mode}
                    type="button"
                    role="radio"
                    aria-checked={checked}
                    onClick={() => setTheme(mode)}
                    className={`relative inline-flex min-h-11 items-center justify-center gap-1.5 rounded-lg px-3.5 text-xs font-semibold whitespace-nowrap transition-colors sm:min-h-9 ${
                      checked ? 'text-ink' : 'text-muted hover:text-ink'
                    }`}
                  >
                    {checked && (
                      <motion.span
                        layoutId="security-theme-pill"
                        transition={FG_SPRING}
                        className="pointer-events-none absolute inset-0 rounded-lg border border-line bg-surface shadow-xs"
                      />
                    )}
                    <span className="relative z-10 inline-flex items-center gap-1.5">
                      {mode === 'dark' ? <Moon size={14} /> : <Sun size={14} />}
                      <span>{mode === 'dark' ? 'Dark' : 'Light'}</span>
                    </span>
                  </button>
                );
              })}
            </div>
          </section>
        </MotionItem>

        {/* 6. Active Session & Sign Out */}
        <MotionItem>
          <section className="fg-card flex flex-wrap items-center justify-between gap-4 p-6">
            <div className="flex items-start gap-3">
              <ShieldCheck size={18} className="mt-0.5 shrink-0 text-accent" />
              <div>
                <h2 className="m-0 text-[15px] font-semibold text-ink">6. Session</h2>
                <p className="mt-1 mb-0 text-xs text-muted">
                  Protected by a 1-hour Bearer JWT session verified against active account status.
                </p>
              </div>
            </div>

            <motion.button
              type="button"
              whileHover={{ y: -1 }}
              whileTap={{ scale: 0.97 }}
              transition={FG_SPRING}
              onClick={handleSignOut}
              className="inline-flex min-h-11 w-full items-center justify-center gap-2 rounded-xl border border-danger-line bg-danger-soft px-4 text-sm font-semibold whitespace-nowrap text-danger transition-colors hover:border-danger sm:w-auto"
            >
              <LogOut size={16} />
              <span>Sign Out</span>
            </motion.button>
          </section>
        </MotionItem>
      </div>
    </MotionPage>
  );
}
