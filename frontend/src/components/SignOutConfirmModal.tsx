import { AlertTriangle, Loader2, LogOut, X } from 'lucide-react';
import { AnimatePresence, motion } from 'motion/react';
import { useEffect } from 'react';
import { FG_EASE, FG_SPRING } from './MotionPrimitives';

interface SignOutConfirmModalProps {
  open: boolean;
  signingOut: boolean;
  userEmail?: string;
  onCancel: () => void;
  onConfirm: () => void;
}

export function SignOutConfirmModal({
  open,
  signingOut,
  userEmail,
  onCancel,
  onConfirm,
}: SignOutConfirmModalProps) {
  useEffect(() => {
    if (!open) return;
    const handleKeyDown = (event: KeyboardEvent) => {
      if (event.key === 'Escape' && !signingOut) {
        onCancel();
      }
    };
    document.addEventListener('keydown', handleKeyDown);
    return () => document.removeEventListener('keydown', handleKeyDown);
  }, [open, signingOut, onCancel]);

  return (
    <AnimatePresence>
      {open && (
        <motion.div
          initial={{ opacity: 0 }}
          animate={{ opacity: 1 }}
          exit={{ opacity: 0 }}
          transition={{ duration: 0.16, ease: FG_EASE }}
          onClick={() => {
            if (!signingOut) onCancel();
          }}
          className="fixed inset-0 z-50 grid place-items-center bg-black/60 p-4 backdrop-blur-xs"
        >
          <motion.div
            role="alertdialog"
            aria-modal="true"
            aria-labelledby="signout-warning-title"
            aria-describedby="signout-warning-desc"
            initial={{ opacity: 0, y: 12, scale: 0.98 }}
            animate={{ opacity: 1, y: 0, scale: 1 }}
            exit={{ opacity: 0, y: 8, scale: 0.98 }}
            transition={{ duration: 0.18, ease: FG_EASE }}
            onClick={(e) => e.stopPropagation()}
            className="w-full max-w-md rounded-lg border border-line-strong bg-surface p-6"
            style={{ boxShadow: 'var(--float-shadow)' }}
          >
            <div className="flex items-start justify-between gap-3">
              <div className="flex items-center gap-2.5">
                <AlertTriangle size={19} className="shrink-0 text-warning" />
                <h2
                  id="signout-warning-title"
                  className="text-base font-semibold tracking-tight text-ink"
                >
                  Sign out of FlowGuard?
                </h2>
              </div>
              <button
                type="button"
                disabled={signingOut}
                onClick={onCancel}
                aria-label="Close dialog"
                className="text-muted transition-colors hover:text-ink disabled:opacity-50"
              >
                <X size={18} />
              </button>
            </div>

            <p
              id="signout-warning-desc"
              className="mt-3 text-sm leading-relaxed text-muted"
            >
              This will end your current session
              {userEmail ? (
                <>
                  {' '}
                  for <strong className="font-medium text-ink">{userEmail}</strong>
                </>
              ) : null}{' '}
              on this browser. Any unsaved form changes on this page will be lost, and you will
              need to sign in again to access your workspace.
            </p>

            <div className="mt-6 flex items-center justify-end gap-2.5">
              <motion.button
                type="button"
                disabled={signingOut}
                whileTap={{ scale: 0.98 }}
                transition={FG_SPRING}
                onClick={onCancel}
                className="rounded-md border border-line bg-surface-2 px-4 py-2 text-xs font-medium text-ink transition-colors hover:border-line-strong hover:bg-surface-3 disabled:opacity-50"
              >
                Stay signed in
              </motion.button>
              <motion.button
                type="button"
                disabled={signingOut}
                whileTap={{ scale: 0.98 }}
                transition={FG_SPRING}
                onClick={onConfirm}
                className="inline-flex items-center gap-1.5 rounded-md border border-danger-line bg-danger-soft px-4 py-2 text-xs font-semibold text-danger transition-opacity hover:opacity-90 disabled:opacity-60"
              >
                {signingOut ? (
                  <>
                    <Loader2 size={14} className="animate-spin" />
                    <span>Signing out…</span>
                  </>
                ) : (
                  <>
                    <LogOut size={14} />
                    <span>Sign out</span>
                  </>
                )}
              </motion.button>
            </div>
          </motion.div>
        </motion.div>
      )}
    </AnimatePresence>
  );
}
