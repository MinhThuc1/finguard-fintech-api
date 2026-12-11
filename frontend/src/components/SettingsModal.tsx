import { ChevronRight, KeyRound, Moon, Settings, Sun, X } from 'lucide-react';
import { AnimatePresence, motion } from 'motion/react';
import { useEffect } from 'react';
import { useUiStore } from '../store/ui.store';
import { FG_EASE, FG_SPRING } from './MotionPrimitives';

interface SettingsModalProps {
  open: boolean;
  onClose: () => void;
  onOpenChangePassword: () => void;
}

export function SettingsModal({
  open,
  onClose,
  onOpenChangePassword,
}: SettingsModalProps) {
  const theme = useUiStore((s) => s.theme);
  const setTheme = useUiStore((s) => s.setTheme);

  useEffect(() => {
    if (!open) return;
    const handleKeyDown = (event: KeyboardEvent) => {
      if (event.key === 'Escape') {
        onClose();
      }
    };
    document.addEventListener('keydown', handleKeyDown);
    return () => document.removeEventListener('keydown', handleKeyDown);
  }, [open, onClose]);

  return (
    <AnimatePresence>
      {open && (
        <motion.div
          initial={{ opacity: 0 }}
          animate={{ opacity: 1 }}
          exit={{ opacity: 0 }}
          transition={{ duration: 0.16, ease: FG_EASE }}
          onClick={onClose}
          className="fixed inset-0 z-50 grid place-items-center bg-black/60 p-4 backdrop-blur-xs"
        >
          <motion.div
            role="dialog"
            aria-modal="true"
            aria-labelledby="settings-modal-title"
            initial={{ opacity: 0, y: 12, scale: 0.98 }}
            animate={{ opacity: 1, y: 0, scale: 1 }}
            exit={{ opacity: 0, y: 8, scale: 0.98 }}
            transition={{ duration: 0.18, ease: FG_EASE }}
            onClick={(e) => e.stopPropagation()}
            className="w-full max-w-md rounded-lg border border-line-strong bg-surface p-6"
            style={{ boxShadow: 'var(--float-shadow)' }}
          >
            {/* Header */}
            <div className="flex items-start justify-between gap-3 border-b border-line pb-4">
              <div className="flex items-center gap-2.5">
                <Settings size={17} className="shrink-0 text-accent" />
                <div>
                  <h2
                    id="settings-modal-title"
                    className="text-base font-semibold tracking-tight text-ink"
                  >
                    Settings
                  </h2>
                  <p className="mt-0.5 text-xs text-muted">
                    Manage appearance and account security.
                  </p>
                </div>
              </div>
              <button
                type="button"
                onClick={onClose}
                aria-label="Close settings"
                className="text-muted transition-colors hover:text-ink"
              >
                <X size={18} />
              </button>
            </div>

            {/* Settings Rows */}
            <div className="mt-4 divide-y divide-line">
              {/* Row 1: Theme */}
              <div className="flex items-center justify-between gap-4 py-4 first:pt-1">
                <div className="flex items-start gap-2.5">
                  {theme === 'dark' ? (
                    <Moon size={16} className="mt-0.5 shrink-0 text-accent" />
                  ) : (
                    <Sun size={16} className="mt-0.5 shrink-0 text-accent" />
                  )}
                  <div>
                    <div className="text-sm font-medium text-ink">Theme</div>
                    <p className="mt-0.5 text-xs text-muted">
                      Choose light or dark workspace appearance.
                    </p>
                  </div>
                </div>

                <div
                  role="group"
                  aria-label="Theme preference"
                  className="grid shrink-0 grid-cols-2 gap-1 rounded-md border border-line bg-bg p-1"
                >
                  <button
                    type="button"
                    onClick={() => setTheme('light')}
                    className={`inline-flex items-center gap-1.5 rounded px-2.5 py-1 text-xs font-medium transition-colors ${
                      theme === 'light'
                        ? 'bg-surface-2 text-ink'
                        : 'text-muted hover:text-ink'
                    }`}
                  >
                    <Sun size={13} />
                    <span>Light</span>
                  </button>
                  <button
                    type="button"
                    onClick={() => setTheme('dark')}
                    className={`inline-flex items-center gap-1.5 rounded px-2.5 py-1 text-xs font-medium transition-colors ${
                      theme === 'dark'
                        ? 'bg-surface-2 text-ink'
                        : 'text-muted hover:text-ink'
                    }`}
                  >
                    <Moon size={13} />
                    <span>Dark</span>
                  </button>
                </div>
              </div>

              {/* Row 2: Change Password (opens pop-up modal) */}
              <div className="py-4 last:pb-1">
                <motion.button
                  type="button"
                  whileTap={{ scale: 0.99 }}
                  transition={FG_SPRING}
                  onClick={onOpenChangePassword}
                  className="group flex w-full items-center justify-between gap-4 rounded-md px-1 py-1 text-left transition-colors hover:bg-surface-2/60"
                >
                  <div className="flex items-start gap-2.5">
                    <KeyRound size={16} className="mt-0.5 shrink-0 text-accent" />
                    <div>
                      <div className="text-sm font-medium text-ink">Change password</div>
                      <p className="mt-0.5 text-xs text-muted">
                        Update your sign-in password with a strong replacement.
                      </p>
                    </div>
                  </div>
                  <ChevronRight
                    size={16}
                    className="shrink-0 text-muted transition-transform group-hover:translate-x-0.5 group-hover:text-ink"
                  />
                </motion.button>
              </div>
            </div>
          </motion.div>
        </motion.div>
      )}
    </AnimatePresence>
  );
}
