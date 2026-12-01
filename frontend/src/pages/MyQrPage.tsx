import {
  AlertCircle,
  Check,
  Copy,
  Download,
  Link2,
  Mail,
  QrCode,
  SlidersHorizontal,
  X,
} from 'lucide-react';
import { AnimatePresence, motion } from 'motion/react';
import QRCode from 'qrcode';
import { FormEvent, useEffect, useMemo, useState } from 'react';
import { BrandMark } from '../components/BrandMark';
import { FG_EASE, FG_SPRING, MotionItem, MotionPage } from '../components/MotionPrimitives';
import { QrHubHeader } from '../components/QrHubHeader';
import SpotlightCard from '../components/react-bits/SpotlightCard';
import {
  buildReceiveQrPayload,
  buildWebPaymentLink,
  DEFAULT_VND_LIMITS,
  formatVnd,
  formatVndNumber,
} from '../lib/format';
import { useAuthStore } from '../store/auth.store';
import { useUiStore } from '../store/ui.store';

export function MyQrPage() {
  const user = useAuthStore((s) => s.user);
  const showToast = useUiStore((s) => s.showToast);
  const theme = useUiStore((s) => s.theme);

  const [editingAmount, setEditingAmount] = useState(false);
  const [draftAmount, setDraftAmount] = useState('');
  const [draftNote, setDraftNote] = useState('');
  const [appliedAmount, setAppliedAmount] = useState('');
  const [appliedNote, setAppliedNote] = useState('');
  const [validationError, setValidationError] = useState('');
  const [qrDataUrl, setQrDataUrl] = useState<string>('');
  const [copiedField, setCopiedField] = useState<string | null>(null);

  const walletId = user?.wallet?.id ?? '';
  const isFrozen = user?.wallet?.status === 'FROZEN';

  const payload = useMemo(() => {
    if (!walletId) return '';
    return buildReceiveQrPayload(walletId, {
      amount: appliedAmount,
      note: appliedNote,
    });
  }, [walletId, appliedAmount, appliedNote]);

  const webPaymentLink = useMemo(() => {
    if (!walletId) return '';
    return buildWebPaymentLink(walletId, {
      amount: appliedAmount,
      note: appliedNote,
    });
  }, [walletId, appliedAmount, appliedNote]);

  useEffect(() => {
    if (!payload) return;
    let cancelled = false;
    QRCode.toDataURL(payload, {
      width: 248,
      margin: 2,
      color: {
        dark: '#161513',
        light: '#ffffff',
      },
      errorCorrectionLevel: 'M',
    })
      .then((url) => {
        if (!cancelled) setQrDataUrl(url);
      })
      .catch(() => {
        if (!cancelled) setQrDataUrl('');
      });
    return () => {
      cancelled = true;
    };
  }, [payload]);

  if (!user || !walletId) {
    return (
      <div className="mx-auto w-full max-w-[500px] px-4 py-8">
        <div className="fg-card p-6 text-center text-sm text-muted">
          Wallet information is not available yet.
        </div>
      </div>
    );
  }

  const handleCopy = async (value: string, fieldKey: string, label: string) => {
    try {
      await navigator.clipboard.writeText(value);
      setCopiedField(fieldKey);
      showToast(label);
      setTimeout(() => setCopiedField((prev) => (prev === fieldKey ? null : prev)), 1800);
    } catch {
      showToast('Copy unavailable in this browser');
    }
  };

  const handleApplyAmount = (event: FormEvent) => {
    event.preventDefault();
    setValidationError('');
    const digits = draftAmount.replace(/\D/g, '');
    const noteTrimmed = draftNote.trim();

    if (digits) {
      const value = BigInt(digits);
      if (value < DEFAULT_VND_LIMITS.transferMin) {
        setValidationError(
          `Minimum request amount is ${formatVnd(DEFAULT_VND_LIMITS.transferMin)}.`,
        );
        return;
      }
      if (value > DEFAULT_VND_LIMITS.transferMaxPerTx) {
        setValidationError(
          `Maximum per-transfer request is ${formatVnd(DEFAULT_VND_LIMITS.transferMaxPerTx)}.`,
        );
        return;
      }
    }

    if (noteTrimmed.length > 140) {
      setValidationError('Note must be 140 characters or fewer.');
      return;
    }

    setAppliedAmount(digits);
    setAppliedNote(noteTrimmed);
    setEditingAmount(false);
    showToast(digits ? 'Request amount added to QR' : 'Reset to standard QR');
  };

  const handleClearAmount = () => {
    setDraftAmount('');
    setDraftNote('');
    setAppliedAmount('');
    setAppliedNote('');
    setValidationError('');
    setEditingAmount(false);
    showToast('Cleared requested amount');
  };

  const handleDownloadPng = () => {
    if (!qrDataUrl) return;
    const link = document.createElement('a');
    link.href = qrDataUrl;
    link.download = `finguard-qr-${user.email.replace(/[^a-zA-Z0-9._-]/g, '_')}.png`;
    link.click();
    showToast('QR image saved');
  };

  return (
    <MotionPage className="mx-auto w-full max-w-[500px] px-4 py-6 md:px-6 md:py-8">
      <MotionItem>
        <QrHubHeader active="receive" />
      </MotionItem>

      {isFrozen && (
        <MotionItem>
          <div
            role="alert"
            className="mb-4 flex items-start gap-2.5 rounded-xl border border-warning-line bg-warning-soft px-4 py-3 text-xs leading-relaxed"
            style={{ color: 'var(--warning-ink)' }}
          >
            <AlertCircle size={16} className="mt-0.5 shrink-0 text-warning" />
            <span>
              Your wallet is currently frozen. Other FinGuard users cannot send transfers to this QR
              until your wallet is active again.
            </span>
          </div>
        </MotionItem>
      )}

      {/* FinGuard Vault-Styled Receive QR Pass */}
      <MotionItem>
        <SpotlightCard
          theme={theme}
          spotlightColor={theme === 'dark' ? '#dfb45f' : '#c99738'}
          intensity={theme === 'dark' ? 0.15 : 0.12}
          spotlightSize={320}
          borderGlow={0.5}
          smoothing={0.22}
          className="fg-balance-card rounded-2xl! p-5! sm:p-6!"
        >
          <div className="flex flex-col items-center gap-5">
            {/* Pass Brand Header */}
            <div className="flex w-full items-center justify-between gap-2 border-b border-line pb-3.5">
              <div className="inline-flex items-center gap-2 text-sm font-semibold tracking-tight text-ink">
                <BrandMark size={18} />
                <span>FinGuard</span>
              </div>
              <span className="tabular-mono rounded-full border border-accent-line bg-accent-soft px-2.5 py-0.5 text-[10px] font-medium text-accent uppercase">
                VND Receive
              </span>
            </div>

            {/* Recipient Identity */}
            <div className="w-full min-w-0 text-center">
              <h1 className="m-0 truncate text-lg font-semibold tracking-tight text-ink">
                {user.fullName}
              </h1>
              <p className="mt-0.5 mb-0 truncate text-xs text-muted">{user.email}</p>
            </div>

            {/* Optional Requested Amount Pill */}
            <AnimatePresence>
              {appliedAmount && (
                <motion.div
                  key={`${appliedAmount}-${appliedNote}`}
                  initial={{ opacity: 0, scale: 0.92, y: -4 }}
                  animate={{ opacity: 1, scale: 1, y: 0 }}
                  exit={{ opacity: 0, scale: 0.92, y: -4 }}
                  transition={FG_SPRING}
                  className="tabular-mono inline-flex flex-wrap items-center justify-center gap-1.5 rounded-full border border-accent-line bg-accent-soft px-3.5 py-1 text-xs font-semibold text-accent"
                >
                  <span>{formatVnd(appliedAmount)}</span>
                  {appliedNote && <span className="font-normal text-muted">· {appliedNote}</span>}
                  <button
                    type="button"
                    onClick={handleClearAmount}
                    aria-label="Clear requested amount"
                    className="ml-0.5 inline-flex text-muted transition-colors hover:text-ink"
                  >
                    <X size={13} />
                  </button>
                </motion.div>
              )}
            </AnimatePresence>

            {/* FinGuard Framed QR with Gold Corner Reticles & High-Contrast White Quiet Zone */}
            <motion.div
              key={payload}
              initial={{ scale: 0.97, opacity: 0.85 }}
              animate={{ scale: 1, opacity: 1 }}
              transition={{ duration: 0.24, ease: FG_EASE }}
              className="relative p-3"
            >
              {/* Gold Corner Brackets Echoing ScanQrPage */}
              <span
                aria-hidden="true"
                className="pointer-events-none absolute top-0 left-0 h-5 w-5 rounded-tl-xl border-t-2 border-l-2 border-accent"
              />
              <span
                aria-hidden="true"
                className="pointer-events-none absolute top-0 right-0 h-5 w-5 rounded-tr-xl border-t-2 border-r-2 border-accent"
              />
              <span
                aria-hidden="true"
                className="pointer-events-none absolute bottom-0 left-0 h-5 w-5 rounded-bl-xl border-b-2 border-l-2 border-accent"
              />
              <span
                aria-hidden="true"
                className="pointer-events-none absolute right-0 bottom-0 h-5 w-5 rounded-br-xl border-r-2 border-b-2 border-accent"
              />

              <div className="rounded-xl bg-white p-3.5 shadow-sm">
                {qrDataUrl ? (
                  <img
                    src={qrDataUrl}
                    alt={`FinGuard Receive QR for ${user.fullName}`}
                    width={216}
                    height={216}
                    className="block aspect-square h-auto w-[min(216px,calc(100vw-112px))]"
                  />
                ) : (
                  <div className="grid aspect-square w-[min(216px,calc(100vw-112px))] place-items-center bg-[#f6f5f1] text-[#54504a]">
                    <QrCode size={32} />
                  </div>
                )}
              </div>
            </motion.div>

            {/* Smooth Expanding Dynamic Amount Form */}
            <AnimatePresence initial={false}>
              {editingAmount && (
                <motion.form
                  key="qr-form"
                  initial={{ opacity: 0, height: 0 }}
                  animate={{ opacity: 1, height: 'auto' }}
                  exit={{ opacity: 0, height: 0 }}
                  transition={{ duration: 0.24, ease: FG_EASE }}
                  onSubmit={handleApplyAmount}
                  className="w-full overflow-hidden text-left"
                >
                  <div className="flex flex-col gap-3 rounded-xl border border-line bg-bg p-4">
                    <div className="flex flex-col gap-1.5">
                      <div className="flex items-baseline justify-between gap-2">
                        <label htmlFor="qr-amount" className="text-xs font-medium text-muted">
                          Request Amount (VND)
                        </label>
                        {validationError && !validationError.startsWith('Note') && (
                          <span role="alert" className="text-right text-xs font-medium text-danger">
                            {validationError}
                          </span>
                        )}
                      </div>
                      <input
                        id="qr-amount"
                        inputMode="numeric"
                        maxLength={15}
                        placeholder="150,000"
                        value={draftAmount ? formatVndNumber(draftAmount) : ''}
                        aria-invalid={Boolean(validationError && !validationError.startsWith('Note'))}
                        onChange={(e) => {
                          setDraftAmount(e.target.value.replace(/\D/g, ''));
                          if (validationError) setValidationError('');
                        }}
                        className={`tabular-mono min-h-10.5 w-full rounded-xl border bg-[var(--input-bg)] px-3.5 text-sm text-ink outline-none ${
                          validationError && !validationError.startsWith('Note')
                            ? 'border-danger focus:border-danger'
                            : 'border-line-strong focus:border-accent'
                        }`}
                      />
                    </div>

                    <div className="flex flex-col gap-1.5">
                      <label
                        htmlFor="qr-note"
                        className="flex items-baseline justify-between gap-2 text-xs font-medium text-muted"
                      >
                        <span>Note (Optional)</span>
                        {validationError.startsWith('Note') ? (
                          <span role="alert" className="text-right text-xs font-medium text-danger">
                            {validationError}
                          </span>
                        ) : (
                          <span className="tabular-mono text-[11px]">{draftNote.length}/140</span>
                        )}
                      </label>
                      <input
                        id="qr-note"
                        maxLength={140}
                        placeholder="Lunch split"
                        value={draftNote}
                        onChange={(e) => {
                          setDraftNote(e.target.value);
                          if (validationError) setValidationError('');
                        }}
                        className="min-h-10.5 w-full rounded-xl border border-line-strong bg-[var(--input-bg)] px-3.5 text-sm text-ink outline-none focus:border-accent"
                      />
                    </div>

                    <div className="flex gap-2 pt-1">
                      <motion.button
                        type="submit"
                        whileTap={{ scale: 0.97 }}
                        className="inline-flex min-h-9.5 flex-1 items-center justify-center rounded-xl bg-action px-3 text-xs font-semibold text-action-ink transition-colors hover:bg-action-hover"
                      >
                        Apply to QR
                      </motion.button>
                      <button
                        type="button"
                        onClick={() => {
                          setEditingAmount(false);
                          setValidationError('');
                        }}
                        className="inline-flex min-h-9.5 items-center justify-center rounded-xl border border-line bg-surface-2 px-3 text-xs font-semibold text-ink hover:bg-surface-3"
                      >
                        Cancel
                      </button>
                    </div>
                  </div>
                </motion.form>
              )}
            </AnimatePresence>

            {/* Primary Save & Share Actions */}
            <div className="grid w-full grid-cols-2 gap-2.5">
              <motion.button
                type="button"
                whileHover={{ y: -1 }}
                whileTap={{ scale: 0.97 }}
                transition={FG_SPRING}
                onClick={handleDownloadPng}
                disabled={!qrDataUrl}
                className="inline-flex min-h-11 w-full items-center justify-center gap-2 rounded-xl bg-action px-3 text-xs font-semibold whitespace-nowrap text-action-ink transition-colors hover:bg-action-hover disabled:opacity-50"
              >
                <Download size={15} />
                <span>Save QR</span>
              </motion.button>

              <motion.button
                type="button"
                whileHover={{ y: -1 }}
                whileTap={{ scale: 0.97 }}
                transition={FG_SPRING}
                onClick={() => handleCopy(webPaymentLink, 'link', 'Payment link copied')}
                className="inline-flex min-h-11 w-full items-center justify-center gap-2 rounded-xl border border-accent-line bg-accent-soft px-3 text-xs font-semibold whitespace-nowrap text-accent transition-colors hover:bg-surface-3"
              >
                {copiedField === 'link' ? (
                  <Check size={15} className="text-success" />
                ) : (
                  <Link2 size={15} />
                )}
                <span>{copiedField === 'link' ? 'Copied' : 'Share Link'}</span>
              </motion.button>
            </div>

            {/* Minimalist Quick Utility Row (Bare Icons + Short Labels, Matching Home) */}
            <div className="grid w-full grid-cols-3 gap-1 border-t border-line pt-3.5">
              <button
                type="button"
                onClick={() => {
                  setDraftAmount(appliedAmount);
                  setDraftNote(appliedNote);
                  setEditingAmount((prev) => !prev);
                }}
                className="group flex min-h-13 flex-col items-center justify-center gap-1.5 rounded-xl px-1 py-2 text-center transition-colors hover:bg-[var(--hover-wash)]"
              >
                <SlidersHorizontal size={17} strokeWidth={1.85} className="text-accent" />
                <span className="text-[11px] leading-none font-medium text-muted group-hover:text-ink">
                  {appliedAmount ? 'Edit Amount' : 'Set Amount'}
                </span>
              </button>

              <button
                type="button"
                onClick={() => handleCopy(payload, 'code', 'Payment code copied')}
                className="group flex min-h-13 flex-col items-center justify-center gap-1.5 rounded-xl px-1 py-2 text-center transition-colors hover:bg-[var(--hover-wash)]"
              >
                {copiedField === 'code' ? (
                  <Check size={17} strokeWidth={2} className="text-success" />
                ) : (
                  <Copy size={17} strokeWidth={1.85} className="text-accent" />
                )}
                <span className="text-[11px] leading-none font-medium text-muted group-hover:text-ink">
                  {copiedField === 'code' ? 'Copied' : 'Copy Code'}
                </span>
              </button>

              <button
                type="button"
                onClick={() => handleCopy(user.email, 'email', 'Email copied')}
                className="group flex min-h-13 flex-col items-center justify-center gap-1.5 rounded-xl px-1 py-2 text-center transition-colors hover:bg-[var(--hover-wash)]"
              >
                {copiedField === 'email' ? (
                  <Check size={17} strokeWidth={2} className="text-success" />
                ) : (
                  <Mail size={17} strokeWidth={1.85} className="text-accent" />
                )}
                <span className="text-[11px] leading-none font-medium text-muted group-hover:text-ink">
                  {copiedField === 'email' ? 'Copied' : 'Copy Email'}
                </span>
              </button>
            </div>

            {/* Clean Wallet ID Footer */}
            <div className="flex w-full items-center justify-between gap-2 border-t border-line pt-3 text-xs">
              <span className="text-muted">Wallet ID</span>
              <button
                type="button"
                onClick={() => handleCopy(walletId, 'wallet', 'Wallet ID copied')}
                className="tabular-mono inline-flex items-center gap-1.5 font-medium text-ink transition-colors hover:text-accent"
              >
                <span>{walletId.slice(0, 14)}…</span>
                {copiedField === 'wallet' ? (
                  <Check size={13} className="text-success" />
                ) : (
                  <Copy size={13} />
                )}
              </button>
            </div>
          </div>
        </SpotlightCard>
      </MotionItem>
    </MotionPage>
  );
}
