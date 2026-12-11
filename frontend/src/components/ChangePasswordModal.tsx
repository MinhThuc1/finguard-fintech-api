import {
  AlertCircle,
  ArrowLeft,
  CheckCircle2,
  Eye,
  EyeOff,
  KeyRound,
  Loader2,
  X,
} from 'lucide-react';
import { AnimatePresence, motion } from 'motion/react';
import { type FormEvent, useEffect, useMemo, useState } from 'react';
import { changeAccountPassword } from '../lib/flowguard-api';
import {
  evaluatePasswordStrength,
  toFriendlyErrorMessage,
} from '../lib/flowguard-domain';
import { useAuthStore } from '../store/auth.store';
import { useUiStore } from '../store/ui.store';
import { FG_EASE, FG_SPRING } from './MotionPrimitives';

interface ChangePasswordModalProps {
  open: boolean;
  onClose: () => void;
  onBack?: () => void;
}

export function ChangePasswordModal({
  open,
  onClose,
  onBack,
}: ChangePasswordModalProps) {
  const setTokens = useAuthStore((s) => s.setTokens);
  const showToast = useUiStore((s) => s.showToast);

  const [currentPassword, setCurrentPassword] = useState('');
  const [newPassword, setNewPassword] = useState('');
  const [repeatPassword, setRepeatPassword] = useState('');
  const [showCurrent, setShowCurrent] = useState(false);
  const [showNew, setShowNew] = useState(false);
  const [showRepeat, setShowRepeat] = useState(false);
  const [saving, setSaving] = useState(false);
  const [error, setError] = useState('');
  const [showRepeatMismatch, setShowRepeatMismatch] = useState(false);

  const strength = useMemo(() => evaluatePasswordStrength(newPassword), [newPassword]);
  const hasRepeat = repeatPassword.length > 0;
  const passwordsMatch = newPassword.length > 0 && repeatPassword === newPassword;

  const resetForm = () => {
    setCurrentPassword('');
    setNewPassword('');
    setRepeatPassword('');
    setShowCurrent(false);
    setShowNew(false);
    setShowRepeat(false);
    setError('');
    setShowRepeatMismatch(false);
  };

  useEffect(() => {
    if (!open) {
      resetForm();
      return;
    }
    const handleKeyDown = (event: KeyboardEvent) => {
      if (event.key === 'Escape' && !saving) {
        onClose();
      }
    };
    document.addEventListener('keydown', handleKeyDown);
    return () => document.removeEventListener('keydown', handleKeyDown);
  }, [open, saving, onClose]);

  const handleSubmit = async (event: FormEvent) => {
    event.preventDefault();
    setError('');

    if (!currentPassword) {
      setError('Enter your current password.');
      return;
    }
    if (!strength.meetsConstraints) {
      setError(
        'New password must be 8–72 characters and include uppercase, lowercase, a number, and a symbol.',
      );
      return;
    }
    if (newPassword === currentPassword) {
      setError('New password must be different from your current password.');
      return;
    }
    if (repeatPassword !== newPassword) {
      setShowRepeatMismatch(true);
      setError('Repeated new password does not match.');
      return;
    }

    setSaving(true);
    try {
      const res = await changeAccountPassword({ currentPassword, newPassword });
      setTokens(res.accessToken);
      resetForm();
      showToast('Password updated');
      onClose();
    } catch (err) {
      const code = (err as { response?: { data?: { code?: string; errorCode?: string } } })
        ?.response?.data;
      if (code?.code === 'INVALID_CREDENTIALS' || code?.errorCode === 'INVALID_CREDENTIALS') {
        setError('Your current password is incorrect.');
      } else {
        setError(
          toFriendlyErrorMessage(
            err,
            'Could not update your password right now. Please try again.',
          ),
        );
      }
    } finally {
      setSaving(false);
    }
  };

  return (
    <AnimatePresence>
      {open && (
        <motion.div
          initial={{ opacity: 0 }}
          animate={{ opacity: 1 }}
          exit={{ opacity: 0 }}
          transition={{ duration: 0.16, ease: FG_EASE }}
          onClick={() => {
            if (!saving) onClose();
          }}
          className="fixed inset-0 z-50 grid place-items-center bg-black/60 p-4 backdrop-blur-xs"
        >
          <motion.div
            role="dialog"
            aria-modal="true"
            aria-labelledby="change-password-modal-title"
            initial={{ opacity: 0, y: 12, scale: 0.98 }}
            animate={{ opacity: 1, y: 0, scale: 1 }}
            exit={{ opacity: 0, y: 8, scale: 0.98 }}
            transition={{ duration: 0.18, ease: FG_EASE }}
            onClick={(e) => e.stopPropagation()}
            className="w-full max-w-md rounded-lg border border-line-strong bg-surface p-6"
            style={{ boxShadow: 'var(--float-shadow)' }}
          >
            {/* Header */}
            <div className="flex items-start justify-between gap-3">
              <div className="flex items-center gap-2.5">
                {onBack && (
                  <button
                    type="button"
                    disabled={saving}
                    onClick={onBack}
                    aria-label="Back to settings"
                    className="inline-flex h-7 w-7 items-center justify-center rounded-md text-muted transition-colors hover:bg-surface-2 hover:text-ink disabled:opacity-50"
                  >
                    <ArrowLeft size={16} />
                  </button>
                )}
                <KeyRound size={17} className="shrink-0 text-accent" />
                <h2
                  id="change-password-modal-title"
                  className="text-base font-semibold tracking-tight text-ink"
                >
                  Change password
                </h2>
              </div>
              <button
                type="button"
                disabled={saving}
                onClick={onClose}
                aria-label="Close dialog"
                className="text-muted transition-colors hover:text-ink disabled:opacity-50"
              >
                <X size={18} />
              </button>
            </div>

            {error && (
              <div
                role="alert"
                className="mt-4 flex items-start gap-2 rounded-md border border-danger-line bg-danger-soft px-3 py-2.5 text-xs text-danger"
              >
                <AlertCircle size={14} className="mt-0.5 shrink-0" />
                <span>{error}</span>
              </div>
            )}

            <form onSubmit={handleSubmit} className="mt-5 space-y-4" noValidate>
              {/* Current Password */}
              <div>
                <label
                  htmlFor="modal-current-password"
                  className="mb-1.5 block text-xs font-medium text-ink"
                >
                  Current password
                </label>
                <div className="relative">
                  <input
                    id="modal-current-password"
                    type={showCurrent ? 'text' : 'password'}
                    autoComplete="current-password"
                    maxLength={72}
                    value={currentPassword}
                    onFocus={() => {
                      if (error) setError('');
                    }}
                    onChange={(e) => {
                      setCurrentPassword(e.target.value);
                      if (error) setError('');
                    }}
                    disabled={saving}
                    placeholder="Enter current password"
                    className="w-full rounded-md border border-line bg-[var(--input-bg)] py-2.5 pr-10 pl-3.5 text-sm text-ink placeholder:text-muted-subtle focus:border-accent focus:outline-none"
                  />
                  <button
                    type="button"
                    onClick={() => setShowCurrent((v) => !v)}
                    aria-label={showCurrent ? 'Hide current password' : 'Show current password'}
                    className="absolute top-1/2 right-3 -translate-y-1/2 text-muted transition-colors hover:text-ink"
                  >
                    {showCurrent ? <EyeOff size={16} /> : <Eye size={16} />}
                  </button>
                </div>
              </div>

              {/* New Password + Create-Account Strength Constraints */}
              <div>
                <label
                  htmlFor="modal-new-password"
                  className="mb-1.5 block text-xs font-medium text-ink"
                >
                  New password
                </label>
                <div className="relative">
                  <input
                    id="modal-new-password"
                    type={showNew ? 'text' : 'password'}
                    autoComplete="new-password"
                    minLength={8}
                    maxLength={72}
                    value={newPassword}
                    onFocus={() => {
                      if (error) setError('');
                      setShowRepeatMismatch(false);
                    }}
                    onChange={(e) => {
                      setNewPassword(e.target.value);
                      if (error) setError('');
                      setShowRepeatMismatch(false);
                    }}
                    disabled={saving}
                    placeholder="Choose a strong new password"
                    className="w-full rounded-md border border-line bg-[var(--input-bg)] py-2.5 pr-10 pl-3.5 text-sm text-ink placeholder:text-muted-subtle focus:border-accent focus:outline-none"
                  />
                  <button
                    type="button"
                    onClick={() => setShowNew((v) => !v)}
                    aria-label={showNew ? 'Hide new password' : 'Show new password'}
                    className="absolute top-1/2 right-3 -translate-y-1/2 text-muted transition-colors hover:text-ink"
                  >
                    {showNew ? <EyeOff size={16} /> : <Eye size={16} />}
                  </button>
                </div>

                {/* Live Password Strength Meter (same constraints as Create Account) */}
                <div aria-live="polite" className="mt-2 flex flex-col gap-1.5">
                  <div
                    role="progressbar"
                    aria-label="New password strength"
                    aria-valuemin={0}
                    aria-valuemax={strength.total}
                    aria-valuenow={strength.score}
                    className="h-1.5 w-full overflow-hidden rounded-full bg-surface-2"
                  >
                    <motion.div
                      initial={false}
                      animate={{ width: `${strength.percent}%` }}
                      transition={{ duration: 0.22, ease: FG_EASE }}
                      className={`h-full rounded-full transition-colors duration-200 ${strength.barColor}`}
                    />
                  </div>
                  <p
                    className={`m-0 text-xs transition-colors ${
                      strength.isStrong ? 'text-success' : 'text-muted'
                    }`}
                  >
                    {strength.hint}
                  </p>
                </div>
              </div>

              {/* Repeat New Password */}
              <div>
                <div className="mb-1.5 flex items-baseline justify-between gap-2">
                  <label
                    htmlFor="modal-repeat-password"
                    className="block text-xs font-medium text-ink"
                  >
                    Repeat new password
                  </label>
                  {hasRepeat && passwordsMatch && (
                    <span className="inline-flex items-center gap-1 text-[11px] font-medium text-success">
                      <CheckCircle2 size={12} />
                      <span>Matches</span>
                    </span>
                  )}
                  {hasRepeat && !passwordsMatch && showRepeatMismatch && (
                    <span className="inline-flex items-center gap-1 text-[11px] font-medium text-danger">
                      <span>Does not match</span>
                    </span>
                  )}
                </div>
                <div className="relative">
                  <input
                    id="modal-repeat-password"
                    type={showRepeat ? 'text' : 'password'}
                    autoComplete="new-password"
                    minLength={8}
                    maxLength={72}
                    value={repeatPassword}
                    onFocus={() => {
                      if (error) setError('');
                      setShowRepeatMismatch(false);
                    }}
                    onBlur={() => {
                      if (repeatPassword.length > 0 && repeatPassword !== newPassword) {
                        setShowRepeatMismatch(true);
                      }
                    }}
                    onChange={(e) => {
                      setRepeatPassword(e.target.value);
                      if (error) setError('');
                      setShowRepeatMismatch(false);
                    }}
                    disabled={saving}
                    placeholder="Re-enter your new password"
                    className={`w-full rounded-md border bg-[var(--input-bg)] py-2.5 pr-10 pl-3.5 text-sm text-ink placeholder:text-muted-subtle focus:outline-none ${
                      hasRepeat && !passwordsMatch && showRepeatMismatch
                        ? 'border-danger focus:border-danger'
                        : 'border-line focus:border-accent'
                    }`}
                  />
                  <button
                    type="button"
                    onClick={() => setShowRepeat((v) => !v)}
                    aria-label={showRepeat ? 'Hide repeated password' : 'Show repeated password'}
                    className="absolute top-1/2 right-3 -translate-y-1/2 text-muted transition-colors hover:text-ink"
                  >
                    {showRepeat ? <EyeOff size={16} /> : <Eye size={16} />}
                  </button>
                </div>
              </div>

              <div className="flex items-center justify-end gap-2.5 pt-2">
                <button
                  type="button"
                  disabled={saving}
                  onClick={onBack ?? onClose}
                  className="rounded-md border border-line bg-surface-2 px-4 py-2 text-xs font-medium text-ink transition-colors hover:border-line-strong hover:bg-surface-3 disabled:opacity-50"
                >
                  Cancel
                </button>
                <motion.button
                  type="submit"
                  disabled={saving}
                  whileTap={{ scale: 0.98 }}
                  transition={FG_SPRING}
                  className="inline-flex items-center gap-2 rounded-md bg-action px-4 py-2 text-xs font-semibold text-action-ink transition-colors hover:bg-action-hover disabled:opacity-60"
                >
                  {saving && <Loader2 size={14} className="animate-spin" />}
                  <span>Update password</span>
                </motion.button>
              </div>
            </form>
          </motion.div>
        </motion.div>
      )}
    </AnimatePresence>
  );
}
