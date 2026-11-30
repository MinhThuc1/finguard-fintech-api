import {
  AlertCircle,
  ArrowLeft,
  Check,
  Copy,
  Download,
  QrCode,
  SlidersHorizontal,
  X,
} from 'lucide-react';
import { AnimatePresence, motion } from 'motion/react';
import QRCode from 'qrcode';
import { FormEvent, useEffect, useMemo, useState } from 'react';
import { Link } from 'react-router-dom';
import { FG_EASE, FG_SPRING, MotionItem, MotionPage } from '../components/MotionPrimitives';
import GlareHover from '../components/react-bits/GlareHover';
import Magnet from '../components/react-bits/Magnet';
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
      width: 240,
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
      showToast('Copy unavailable — select the code manually below');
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
      setValidationError('Memo must be 140 characters or fewer.');
      return;
    }

    setAppliedAmount(digits);
    setAppliedNote(noteTrimmed);
    setEditingAmount(false);
    showToast(digits ? 'Dynamic request QR updated' : 'Static receive QR restored');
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
    showToast('QR image downloaded');
  };

  return (
    <MotionPage className="mx-auto w-full max-w-[520px] px-4 py-6 md:px-6 md:py-8">
      <MotionItem>
        <header className="mb-6 flex items-center justify-between gap-3">
          <div className="flex items-center gap-3">
            <motion.div whileHover={{ x: -2 }} whileTap={{ scale: 0.96 }} transition={FG_SPRING}>
              <Link
                to="/"
                className="inline-flex min-h-11 items-center gap-1.5 rounded-xl border border-line bg-surface-2 px-3 text-xs font-semibold whitespace-nowrap text-ink transition-colors hover:border-line-strong hover:bg-surface-3 sm:min-h-9"
              >
                <ArrowLeft size={14} />
                <span>Home</span>
              </Link>
            </motion.div>
            <h1 className="m-0 text-xl font-semibold tracking-tight text-ink">My Receive QR</h1>
          </div>
        </header>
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
              Your wallet is frozen. Other FinGuard users cannot send transfers to this QR until your
              wallet is unfrozen.
            </span>
          </div>
        </MotionItem>
      )}

      <MotionItem>
        <SpotlightCard
          theme={theme}
          spotlightColor={theme === 'dark' ? '#dfb45f' : '#c99738'}
          intensity={theme === 'dark' ? 0.12 : 0.1}
          spotlightSize={300}
          borderGlow={0.4}
          smoothing={0.22}
          className="fg-card rounded-2xl! p-4! sm:p-6!"
        >
          <div className="flex flex-col items-center gap-5 text-center">
            <div className="w-full min-w-0">
              <div className="truncate text-lg font-semibold text-ink">{user.fullName}</div>
              <div className="truncate text-[13px] text-muted">{user.email}</div>
            </div>

            <AnimatePresence>
              {appliedAmount && (
                <motion.div
                  key={`${appliedAmount}-${appliedNote}`}
                  initial={{ opacity: 0, scale: 0.9, y: -4 }}
                  animate={{ opacity: 1, scale: 1, y: 0 }}
                  exit={{ opacity: 0, scale: 0.9, y: -4 }}
                  transition={FG_SPRING}
                  className="tabular-mono inline-flex flex-wrap items-center justify-center gap-1.5 rounded-full border border-accent-line bg-accent-soft px-3 py-1 text-xs font-medium text-accent"
                >
                  <span>Requested: {formatVnd(appliedAmount)}</span>
                  {appliedNote && <span className="text-muted">· {appliedNote}</span>}
                </motion.div>
              )}
            </AnimatePresence>

            {/* Solid #ffffff Quiet Zone with subtle metallic rim glint on hover (NFR-UX-04) */}
            <motion.div
              key={payload}
              initial={{ scale: 0.96, opacity: 0.85 }}
              animate={{ scale: 1, opacity: 1 }}
              transition={{ duration: 0.24, ease: FG_EASE }}
              className="max-w-full"
            >
              <GlareHover
                width="auto"
                height="auto"
                background="#ffffff"
                borderColor="var(--line-strong)"
                borderRadius="16px"
                glareColor="#dfb45f"
                glareOpacity={0.12}
                variant="sheen"
                rimGlint
                transitionDuration={650}
                className="inline-flex! max-w-full p-4 text-[#161513] sm:p-5"
              >
                <div className="flex flex-col items-center gap-2.5">
                  {qrDataUrl ? (
                    <img
                      src={qrDataUrl}
                      alt={`FinGuard Receive QR for ${user.fullName}`}
                      width={220}
                      height={220}
                      className="block aspect-square h-auto w-[min(220px,calc(100vw-96px))]"
                    />
                  ) : (
                    <div className="grid aspect-square w-[min(220px,calc(100vw-96px))] place-items-center bg-[#f6f5f1] text-[#54504a]">
                      <QrCode size={32} />
                    </div>
                  )}
                  <span className="tabular-mono text-[11px] font-medium text-[#54504a]">
                    FinGuard P2P · Single-ID QR
                  </span>
                </div>
              </GlareHover>
            </motion.div>

            {/* Smooth Expanding Dynamic Amount Form */}
            <AnimatePresence mode="wait" initial={false}>
              {editingAmount ? (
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
                      <label htmlFor="qr-amount" className="text-xs font-medium text-muted">
                        Request Amount (VND)
                      </label>
                      <input
                        id="qr-amount"
                        inputMode="numeric"
                        placeholder="150,000"
                        value={draftAmount ? formatVndNumber(draftAmount) : ''}
                        onChange={(e) => setDraftAmount(e.target.value.replace(/\D/g, ''))}
                        className="tabular-mono min-h-10.5 w-full rounded-xl border border-line-strong bg-[var(--input-bg)] px-3.5 text-sm text-ink outline-none focus:border-accent"
                      />
                    </div>

                    <div className="flex flex-col gap-1.5">
                      <label
                        htmlFor="qr-note"
                        className="flex items-center justify-between text-xs font-medium text-muted"
                      >
                        <span>Optional Memo</span>
                        <span className="tabular-mono text-[11px]">{draftNote.length}/140</span>
                      </label>
                      <input
                        id="qr-note"
                        maxLength={140}
                        placeholder="Lunch split"
                        value={draftNote}
                        onChange={(e) => setDraftNote(e.target.value)}
                        className="min-h-10.5 w-full rounded-xl border border-line-strong bg-[var(--input-bg)] px-3.5 text-sm text-ink outline-none focus:border-accent"
                      />
                    </div>

                    {validationError && (
                      <div
                        role="alert"
                        className="rounded-lg border border-danger-line bg-danger-soft px-3 py-2 text-xs"
                        style={{ color: 'var(--danger-ink)' }}
                      >
                        {validationError}
                      </div>
                    )}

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
              ) : (
                <motion.div
                  key="qr-btns"
                  initial={{ opacity: 0 }}
                  animate={{ opacity: 1 }}
                  exit={{ opacity: 0 }}
                  transition={{ duration: 0.16 }}
                  className="flex flex-wrap items-center justify-center gap-2"
                >
                  <motion.button
                    type="button"
                    whileHover={{ y: -1 }}
                    whileTap={{ scale: 0.96 }}
                    transition={FG_SPRING}
                    onClick={() => {
                      setDraftAmount(appliedAmount);
                      setDraftNote(appliedNote);
                      setEditingAmount(true);
                    }}
                    className="inline-flex min-h-11 items-center gap-1.5 rounded-xl border border-line bg-surface-2 px-4 text-xs font-semibold whitespace-nowrap text-ink transition-colors hover:border-line-strong hover:bg-surface-3 sm:min-h-9 sm:px-3.5"
                  >
                    <SlidersHorizontal size={14} />
                    <span>{appliedAmount ? 'Edit Amount' : 'Set Amount'}</span>
                  </motion.button>
                  {appliedAmount && (
                    <button
                      type="button"
                      onClick={handleClearAmount}
                      className="inline-flex min-h-11 items-center gap-1 rounded-xl px-3 text-xs font-medium whitespace-nowrap text-muted transition hover:bg-[var(--hover-wash)] hover:text-ink sm:min-h-9"
                    >
                      <X size={14} />
                      <span>Clear Amount</span>
                    </button>
                  )}
                </motion.div>
              )}
            </AnimatePresence>

            {/* Share & Save Action Bar */}
            <div className="grid w-full grid-cols-1 gap-2 sm:grid-cols-2">
              <Magnet
                padding={18}
                magnetStrength={5}
                maxOffset={4}
                tilt={0}
                scale={1.01}
                wrapperClassName="w-full"
                innerClassName="w-full"
              >
                <button
                  type="button"
                  onClick={handleDownloadPng}
                  disabled={!qrDataUrl}
                  className="inline-flex min-h-11 w-full items-center justify-center gap-1.5 rounded-xl bg-action px-3 text-xs font-semibold whitespace-nowrap text-action-ink transition-colors hover:bg-action-hover disabled:opacity-50 sm:min-h-10"
                >
                  <Download size={14} />
                  <span>Download PNG</span>
                </button>
              </Magnet>

              <Magnet
                padding={18}
                magnetStrength={5}
                maxOffset={4}
                tilt={0}
                scale={1.01}
                wrapperClassName="w-full"
                innerClassName="w-full"
              >
                <button
                  type="button"
                  onClick={() => handleCopy(webPaymentLink, 'link', 'Web payment link copied')}
                  className="inline-flex min-h-11 w-full items-center justify-center gap-1.5 rounded-xl border border-accent-line bg-accent-soft px-3 text-xs font-semibold whitespace-nowrap text-accent transition-colors hover:bg-surface-3 sm:min-h-10"
                >
                  {copiedField === 'link' ? <Check size={14} className="text-success" /> : <Copy size={14} />}
                  <span>Copy Payment Link</span>
                </button>
              </Magnet>

              <motion.button
                type="button"
                whileHover={{ y: -1 }}
                whileTap={{ scale: 0.97 }}
                transition={FG_SPRING}
                onClick={() => handleCopy(payload, 'code', 'Payment code copied')}
                className="inline-flex min-h-11 items-center justify-center gap-1.5 rounded-xl border border-line bg-surface-2 px-3 text-xs font-semibold whitespace-nowrap text-ink transition-colors hover:border-line-strong hover:bg-surface-3 sm:min-h-10"
              >
                {copiedField === 'code' ? <Check size={14} className="text-success" /> : <Copy size={14} />}
                <span>Copy QR Code</span>
              </motion.button>

              <motion.button
                type="button"
                whileHover={{ y: -1 }}
                whileTap={{ scale: 0.97 }}
                transition={FG_SPRING}
                onClick={() => handleCopy(user.email, 'email', 'Email copied')}
                className="inline-flex min-h-11 items-center justify-center gap-1.5 rounded-xl border border-line bg-surface-2 px-3 text-xs font-semibold whitespace-nowrap text-ink transition-colors hover:border-line-strong hover:bg-surface-3 sm:min-h-10"
              >
                {copiedField === 'email' ? (
                  <Check size={14} className="text-success" />
                ) : (
                  <Copy size={14} />
                )}
                <span>Copy Email</span>
              </motion.button>
            </div>

            {/* Selectable Payload Fallback + Wallet ID Footer */}
            <div className="flex w-full flex-col gap-2 border-t border-line pt-3.5 text-left">
              <div className="flex items-center justify-between gap-2 text-xs">
                <span className="text-muted">Wallet ID</span>
                <button
                  type="button"
                  onClick={() => handleCopy(walletId, 'wallet', 'Wallet ID copied')}
                  className="tabular-mono inline-flex items-center gap-1.5 text-ink transition-colors hover:text-accent"
                >
                  <span>{walletId.slice(0, 20)}…</span>
                  {copiedField === 'wallet' ? (
                    <Check size={13} className="text-success" />
                  ) : (
                    <Copy size={13} />
                  )}
                </button>
              </div>
              <input
                type="text"
                readOnly
                aria-label="FinGuard payment URI"
                value={payload}
                onFocus={(e) => e.currentTarget.select()}
                className="tabular-mono w-full rounded-lg border border-line bg-bg px-2.5 py-1.5 text-[11px] text-muted outline-none"
              />
            </div>
          </div>
        </SpotlightCard>
      </MotionItem>
    </MotionPage>
  );
}
