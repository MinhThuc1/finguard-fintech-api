import jsQR from 'jsqr';
import {
  Camera,
  CheckCircle2,
  ClipboardPaste,
  ImageUp,
  Lock,
  ScanLine,
} from 'lucide-react';
import { motion } from 'motion/react';
import { ChangeEvent, FormEvent, useEffect, useRef, useState } from 'react';
import { Link, useNavigate } from 'react-router-dom';
import { FG_SPRING, MotionItem, MotionPage } from '../components/MotionPrimitives';
import { QrHubHeader } from '../components/QrHubHeader';
import { extractApiErrorMessage, lookupTransferRecipient } from '../lib/finguard-api';
import { formatVnd } from '../lib/format';
import { parseFinGuardQrPayload, type QrParseResult } from '../lib/qr-parser';
import { useAuthStore } from '../store/auth.store';
import { useUiStore } from '../store/ui.store';

type ScanMode = 'camera' | 'upload' | 'paste';

export function ScanQrPage() {
  const user = useAuthStore((s) => s.user);
  const showToast = useUiStore((s) => s.showToast);
  const navigate = useNavigate();

  const [mode, setMode] = useState<ScanMode>('camera');
  const [cameraState, setCameraState] = useState<'idle' | 'requesting' | 'active' | 'denied'>('idle');
  const [cameraMessage, setCameraMessage] = useState('');
  const [pasteInput, setPasteInput] = useState('');
  const [uploadedFileName, setUploadedFileName] = useState('');
  const [decodingImage, setDecodingImage] = useState(false);
  const [parseResult, setParseResult] = useState<QrParseResult | null>(null);
  const [verifyingQrRecipient, setVerifyingQrRecipient] = useState(false);

  const videoRef = useRef<HTMLVideoElement | null>(null);
  const streamRef = useRef<MediaStream | null>(null);
  const canvasRef = useRef<HTMLCanvasElement | null>(null);
  const lastScannedRawRef = useRef<string>('');

  const stopCameraTracks = () => {
    if (streamRef.current) {
      streamRef.current.getTracks().forEach((track) => track.stop());
      streamRef.current = null;
    }
    if (videoRef.current) {
      videoRef.current.srcObject = null;
    }
  };

  useEffect(() => {
    if (mode !== 'camera') {
      stopCameraTracks();
      setCameraState('idle');
      return;
    }

    if (user?.wallet?.status === 'FROZEN') return;

    if (!navigator.mediaDevices?.getUserMedia) {
      setCameraState('denied');
      setCameraMessage('Camera access is unavailable in this browser. Upload a QR image or paste a code instead.');
      return;
    }

    let cancelled = false;
    setCameraState('requesting');
    setCameraMessage('');
    lastScannedRawRef.current = '';

    const openStream = async () => {
      try {
        return await navigator.mediaDevices.getUserMedia({
          video: { facingMode: { ideal: 'environment' } },
          audio: false,
        });
      } catch {
        return await navigator.mediaDevices.getUserMedia({
          video: true,
          audio: false,
        });
      }
    };

    openStream()
      .then((stream) => {
        if (cancelled) {
          stream.getTracks().forEach((t) => t.stop());
          return;
        }
        streamRef.current = stream;
        const video = videoRef.current;
        if (video) {
          video.srcObject = stream;
          void video.play().catch(() => undefined);
        }
        setCameraState('active');
      })
      .catch(() => {
        if (!cancelled) {
          setCameraState('denied');
          setCameraMessage(
            'Camera permission was denied or no webcam was detected. Switch to Upload Image or Paste Code above.',
          );
        }
      });

    return () => {
      cancelled = true;
      stopCameraTracks();
    };
  }, [mode, user?.wallet?.status]);

  // Ensure stream is attached if <video> mounts/updates after stream resolves
  useEffect(() => {
    const video = videoRef.current;
    const stream = streamRef.current;
    if (cameraState === 'active' && video && stream) {
      if (video.srcObject !== stream) {
        video.srcObject = stream;
      }
      void video.play().catch(() => undefined);
    }
  }, [cameraState]);

  // Live QR decoding loop from camera feed
  useEffect(() => {
    if (mode !== 'camera' || cameraState !== 'active' || parseResult?.ok) return;

    let rafId = 0;
    let lastTick = 0;

    const scanFrame = (timestamp: number) => {
      if (timestamp - lastTick >= 180) {
        lastTick = timestamp;
        const video = videoRef.current;
        if (video && video.readyState >= HTMLMediaElement.HAVE_CURRENT_DATA && video.videoWidth > 0) {
          if (!canvasRef.current) {
            canvasRef.current = document.createElement('canvas');
          }
          const canvas = canvasRef.current;
          const maxDim = 640;
          const scale = Math.min(1, maxDim / Math.max(video.videoWidth, video.videoHeight));
          const width = Math.max(1, Math.round(video.videoWidth * scale));
          const height = Math.max(1, Math.round(video.videoHeight * scale));
          if (canvas.width !== width || canvas.height !== height) {
            canvas.width = width;
            canvas.height = height;
          }
          const ctx = canvas.getContext('2d', { willReadFrequently: true });
          if (ctx) {
            ctx.drawImage(video, 0, 0, width, height);
            const imageData = ctx.getImageData(0, 0, width, height);
            const code = jsQR(imageData.data, width, height, {
              inversionAttempts: 'attemptBoth',
            });
            if (code?.data && code.data !== lastScannedRawRef.current) {
              lastScannedRawRef.current = code.data;
              const res = parseFinGuardQrPayload(code.data, user?.wallet?.id);
              setParseResult(res);
              if (res.ok) {
                showToast('Valid FinGuard QR scanned');
                return;
              }
            }
          }
        }
      }
      rafId = window.requestAnimationFrame(scanFrame);
    };

    rafId = window.requestAnimationFrame(scanFrame);
    return () => window.cancelAnimationFrame(rafId);
  }, [mode, cameraState, parseResult?.ok, user?.wallet?.id, showToast]);

  if (!user) return null;
  const isFrozen = user.wallet?.status === 'FROZEN';

  const handlePasteValidate = (e: FormEvent) => {
    e.preventDefault();
    const res = parseFinGuardQrPayload(pasteInput, user.wallet?.id);
    setParseResult(res);
    if (res.ok) {
      showToast('Valid FinGuard QR parsed');
    }
  };

  const handleFileChange = (e: ChangeEvent<HTMLInputElement>) => {
    const file = e.target.files?.[0];
    e.target.value = '';
    if (!file) return;
    if (file.size > 5 * 1024 * 1024) {
      setParseResult({
        ok: false,
        code: 'INVALID_FORMAT',
        message: 'Image file exceeds the 5 MB limit.',
      });
      return;
    }

    setUploadedFileName(file.name);
    setParseResult(null);
    setDecodingImage(true);

    const objectUrl = URL.createObjectURL(file);
    const img = new Image();
    img.onload = () => {
      try {
        const maxDim = 1200;
        const scale = Math.min(1, maxDim / Math.max(img.naturalWidth, img.naturalHeight));
        const width = Math.max(1, Math.round(img.naturalWidth * scale));
        const height = Math.max(1, Math.round(img.naturalHeight * scale));
        const canvas = document.createElement('canvas');
        canvas.width = width;
        canvas.height = height;
        const ctx = canvas.getContext('2d', { willReadFrequently: true });
        if (!ctx) {
          setParseResult({
            ok: false,
            code: 'INVALID_FORMAT',
            message: 'Unable to process image in this browser.',
          });
          return;
        }
        ctx.drawImage(img, 0, 0, width, height);
        const imageData = ctx.getImageData(0, 0, width, height);
        const code = jsQR(imageData.data, width, height, {
          inversionAttempts: 'attemptBoth',
        });

        if (!code?.data) {
          setParseResult({
            ok: false,
            code: 'INVALID_FORMAT',
            message: 'No QR code detected in this image. Please upload a clearer FinGuard QR image.',
          });
          return;
        }

        const res = parseFinGuardQrPayload(code.data, user.wallet?.id);
        setParseResult(res);
        if (res.ok) {
          showToast('Valid FinGuard QR decoded from image');
        }
      } finally {
        URL.revokeObjectURL(objectUrl);
        setDecodingImage(false);
      }
    };
    img.onerror = () => {
      URL.revokeObjectURL(objectUrl);
      setDecodingImage(false);
      setParseResult({
        ok: false,
        code: 'INVALID_FORMAT',
        message: 'Could not read this image file. Please try PNG, JPG, or WebP.',
      });
    };
    img.src = objectUrl;
  };

  const handleOpenPrefilledTransfer = async () => {
    if (!parseResult || !parseResult.ok || verifyingQrRecipient) return;

    setVerifyingQrRecipient(true);
    try {
      await lookupTransferRecipient({ walletId: parseResult.walletId });
    } catch (err) {
      setParseResult({
        ok: false,
        code: 'INVALID_FORMAT',
        message: extractApiErrorMessage(err, 'Recipient wallet not found or unavailable'),
      });
      setVerifyingQrRecipient(false);
      return;
    }
    setVerifyingQrRecipient(false);

    const params = new URLSearchParams({ walletId: parseResult.walletId });
    if (parseResult.amount) params.set('amount', parseResult.amount);
    if (parseResult.note) params.set('note', parseResult.note);
    navigate(`/transfer?${params.toString()}`);
  };

  const modes: { id: ScanMode; label: string; icon: typeof Camera }[] = [
    { id: 'camera', label: 'Camera', icon: Camera },
    { id: 'upload', label: 'Upload Image', icon: ImageUp },
    { id: 'paste', label: 'Paste Code', icon: ClipboardPaste },
  ];

  return (
    <MotionPage className="mx-auto w-full max-w-[540px] px-4 py-6 md:px-6 md:py-8">
      <MotionItem>
        <QrHubHeader active="scan" />
      </MotionItem>

      {isFrozen ? (
        <MotionItem>
          <section className="fg-card flex flex-col items-center gap-4 p-7 text-center">
            <Lock size={26} className="text-danger" aria-hidden="true" />
            <div>
              <h1 className="m-0 text-base font-semibold text-ink">Scan-to-Pay Locked</h1>
              <p className="mt-1.5 mb-0 max-w-[38ch] text-xs leading-relaxed text-muted">
                Your wallet is frozen. Outgoing QR payments are disabled — switch to the My Receive
                QR tab above to view your personal code.
              </p>
            </div>
          </section>
        </MotionItem>
      ) : (
        <div className="flex flex-col gap-4">
          <MotionItem>
            <section className="fg-card flex flex-col gap-4 p-5 sm:p-6">
              {/* 3-Mode MoMo Web Scanner Tabs */}
              <div
                role="tablist"
                aria-label="QR scan input method"
                className="grid grid-cols-3 gap-1 rounded-xl border border-line bg-surface-2 p-1"
              >
                {modes.map(({ id, label, icon: Icon }) => {
                  const active = mode === id;
                  return (
                    <button
                      key={id}
                      type="button"
                      role="tab"
                      aria-selected={active}
                      onClick={() => {
                        setMode(id);
                        setParseResult(null);
                      }}
                      className={`relative inline-flex min-h-10 items-center justify-center gap-1.5 rounded-lg px-2 text-xs font-semibold transition-colors ${
                        active ? 'text-ink' : 'text-muted hover:text-ink'
                      }`}
                    >
                      {active && (
                        <motion.span
                          layoutId="scan-mode-pill"
                          transition={FG_SPRING}
                          className="pointer-events-none absolute inset-0 rounded-lg border border-line bg-surface shadow-xs"
                        />
                      )}
                      <Icon size={14} className="relative z-10" />
                      <span className="relative z-10 truncate">{label}</span>
                    </button>
                  );
                })}
              </div>

              {/* Mode 1: Camera Viewfinder */}
              {mode === 'camera' && (
                <div className="flex flex-col items-center gap-3">
                  <div className="relative aspect-square w-full max-w-[300px] overflow-hidden rounded-2xl border border-line-strong bg-bg">
                    <video
                      ref={videoRef}
                      playsInline
                      muted
                      autoPlay
                      className={`h-full w-full object-cover transition-opacity duration-200 ${
                        cameraState === 'active' ? 'opacity-100' : 'pointer-events-none opacity-0'
                      }`}
                    />
                    {cameraState !== 'active' && (
                      <div className="absolute inset-0 flex h-full flex-col items-center justify-center gap-2.5 p-5 text-center">
                        <ScanLine size={28} className="text-accent" />
                        <p className="m-0 text-xs leading-relaxed text-muted">
                          {cameraState === 'requesting'
                            ? 'Requesting camera access…'
                            : cameraMessage || 'Position a FinGuard QR inside the frame.'}
                        </p>
                      </div>
                    )}

                    {/* MoMo-style Corner Reticles */}
                    <span
                      aria-hidden="true"
                      className="pointer-events-none absolute top-4 left-4 h-7 w-7 rounded-tl-lg border-t-3 border-l-3 border-accent"
                    />
                    <span
                      aria-hidden="true"
                      className="pointer-events-none absolute top-4 right-4 h-7 w-7 rounded-tr-lg border-t-3 border-r-3 border-accent"
                    />
                    <span
                      aria-hidden="true"
                      className="pointer-events-none absolute bottom-4 left-4 h-7 w-7 rounded-bl-lg border-b-3 border-l-3 border-accent"
                    />
                    <span
                      aria-hidden="true"
                      className="pointer-events-none absolute right-4 bottom-4 h-7 w-7 rounded-br-lg border-r-3 border-b-3 border-accent"
                    />
                  </div>
                  <p className="m-0 text-center text-xs text-muted">
                    Align a <code className="tabular-mono">finguard://pay</code> QR inside the frame,
                    or switch to <strong>Upload Image</strong> / <strong>Paste Code</strong>.
                  </p>
                </div>
              )}

              {/* Mode 2: Upload Image from Gallery (Vietnamese Zalo/Messenger habit) */}
              {mode === 'upload' && (
                <label className="flex cursor-pointer flex-col items-center justify-center gap-2.5 rounded-2xl border border-dashed border-line-strong bg-bg px-5 py-10 text-center transition-colors hover:border-accent">
                  <ImageUp size={24} className="text-accent" aria-hidden="true" />
                  <div className="text-sm font-semibold text-ink">
                    {decodingImage
                      ? 'Scanning QR image…'
                      : uploadedFileName
                        ? uploadedFileName
                        : 'Choose QR image from device'}
                  </div>
                  <p className="m-0 text-xs text-muted">
                    Supports PNG, JPG, WebP up to 5 MB (decoded locally in browser).
                  </p>
                  <input
                    type="file"
                    accept="image/png,image/jpeg,image/webp"
                    onChange={handleFileChange}
                    className="sr-only"
                  />
                </label>
              )}

              {/* Mode 3: Paste FinGuard Payment URI / Link (Live Parser) */}
              {mode === 'paste' && (
                <form onSubmit={handlePasteValidate} noValidate className="flex flex-col gap-3">
                  <div className="flex items-baseline justify-between gap-2">
                    <label htmlFor="qr-paste-input" className="text-xs font-medium text-muted">
                      FinGuard QR Code or Payment Link
                    </label>
                    {parseResult && !parseResult.ok && (
                      <span role="alert" className="text-right text-xs font-medium text-danger">
                        {parseResult.message}
                        {parseResult.code === 'VIETQR_BANK' && (
                          <Link to="/top-up" className="ml-1.5 font-semibold text-accent underline">
                            Top Up →
                          </Link>
                        )}
                      </span>
                    )}
                  </div>
                  <textarea
                    id="qr-paste-input"
                    rows={3}
                    required
                    placeholder="finguard://pay?v=1&walletId=550e8400-e29b-41d4-a716-446655440000&amount=150000&note=Lunch"
                    value={pasteInput}
                    aria-invalid={Boolean(parseResult && !parseResult.ok)}
                    onChange={(e) => {
                      setPasteInput(e.target.value);
                      if (parseResult && !parseResult.ok) setParseResult(null);
                    }}
                    className={`tabular-mono w-full rounded-xl border bg-[var(--input-bg)] p-3 text-xs text-ink outline-none focus:ring-3 ${
                      parseResult && !parseResult.ok
                        ? 'border-danger focus:border-danger focus:ring-danger-soft'
                        : 'border-line-strong focus:border-accent focus:ring-accent-soft'
                    }`}
                  />
                  <div className="flex flex-wrap items-center justify-between gap-2">
                    <Link
                      to="/transfer"
                      className="text-xs font-medium text-muted underline-offset-2 hover:text-ink hover:underline"
                    >
                      Or enter recipient email manually →
                    </Link>
                    <motion.button
                      type="submit"
                      whileTap={{ scale: 0.97 }}
                      className="inline-flex min-h-10 items-center gap-1.5 rounded-xl bg-action px-4 text-xs font-semibold text-action-ink transition-colors hover:bg-action-hover"
                    >
                      <span>Check QR Code</span>
                    </motion.button>
                  </div>
                </form>
              )}

              {/* Non-paste (e.g. file upload size) error feedback */}
              {mode !== 'paste' && parseResult && !parseResult.ok && (
                <p role="alert" className="m-0 text-xs font-medium text-danger">
                  {parseResult.message}
                </p>
              )}

              {parseResult && parseResult.ok && (
                <div className="flex flex-col gap-3 rounded-xl border border-success-line bg-success-soft p-4 text-xs">
                  <div className="flex items-center gap-2 font-semibold text-success">
                    <CheckCircle2 size={15} />
                    <span>Valid FinGuard QR Code</span>
                  </div>
                  <div className="overflow-hidden rounded-lg border border-line bg-surface text-xs">
                    <div className="flex items-center justify-between gap-2 border-b border-line px-3 py-2">
                      <span className="text-muted">Target Wallet ID</span>
                      <span className="tabular-mono font-medium text-ink">
                        {parseResult.walletId.slice(0, 18)}…
                      </span>
                    </div>
                    {parseResult.amount && (
                      <div className="flex items-center justify-between gap-2 border-b border-line px-3 py-2">
                        <span className="text-muted">Requested Amount</span>
                        <span className="tabular-mono font-semibold text-ink">
                          {formatVnd(parseResult.amount)}
                        </span>
                      </div>
                    )}
                    {parseResult.note && (
                      <div className="flex items-center justify-between gap-2 px-3 py-2">
                        <span className="text-muted">Memo</span>
                        <span className="font-medium text-ink">{parseResult.note}</span>
                      </div>
                    )}
                  </div>
                  <button
                    type="button"
                    onClick={handleOpenPrefilledTransfer}
                    className="inline-flex min-h-10 w-full items-center justify-center gap-1.5 rounded-xl bg-action px-4 text-xs font-semibold text-action-ink transition-colors hover:bg-action-hover"
                  >
                    <span>Continue to Pre-filled Transfer</span>
                  </button>
                </div>
              )}
            </section>
          </MotionItem>
        </div>
      )}
    </MotionPage>
  );
}
