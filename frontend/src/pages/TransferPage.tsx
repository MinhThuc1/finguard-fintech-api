import {
  ArrowLeft,
  Lock,
  ScanLine,
  Send,
  Users,
  Wallet,
  X,
} from 'lucide-react';
import { motion } from 'motion/react';
import { useMemo, useState } from 'react';
import { Link, useSearchParams } from 'react-router-dom';
import { FG_SPRING, MotionItem, MotionPage } from '../components/MotionPrimitives';
import { PendingBeBanner } from '../components/PendingBeBanner';
import { DEFAULT_VND_LIMITS, formatVnd, formatVndNumber } from '../lib/format';
import { useAuthStore } from '../store/auth.store';
import { useUiStore } from '../store/ui.store';

const QUICK_TRANSFER_AMOUNTS = ['50000', '100000', '200000', '500000', '1000000'] as const;
const QUICK_MEMO_PILLS = ['Lunch', 'Coffee', 'Split bill', 'Rent'] as const;

export function TransferPage() {
  const user = useAuthStore((s) => s.user);
  const showToast = useUiStore((s) => s.showToast);
  const [searchParams] = useSearchParams();

  const linkedWalletId = searchParams.get('walletId') ?? '';
  const initialAmount = (searchParams.get('amount') ?? '').replace(/\D/g, '');
  const initialNote = (searchParams.get('note') ?? '').slice(0, 140);

  const [recipientInput, setRecipientInput] = useState(linkedWalletId);
  const [amountDigits, setAmountDigits] = useState(initialAmount);
  const [memo, setMemo] = useState(initialNote);

  if (!user) return null;

  const wallet = user.wallet;
  const isFrozen = wallet?.status === 'FROZEN';

  const currentBalance = useMemo(() => {
    try {
      return BigInt(wallet?.balance ?? '0');
    } catch {
      return 0n;
    }
  }, [wallet?.balance]);

  const parsedAmount = useMemo(() => {
    if (!amountDigits) return null;
    try {
      return BigInt(amountDigits);
    } catch {
      return null;
    }
  }, [amountDigits]);

  const shortfall = useMemo(() => {
    if (parsedAmount === null || parsedAmount <= currentBalance) return 0n;
    return parsedAmount - currentBalance;
  }, [parsedAmount, currentBalance]);

  const amountError = useMemo(() => {
    if (parsedAmount === null) return '';
    if (parsedAmount < DEFAULT_VND_LIMITS.transferMin) {
      return `Minimum transfer amount is ${formatVnd(DEFAULT_VND_LIMITS.transferMin)}.`;
    }
    if (parsedAmount > DEFAULT_VND_LIMITS.transferMaxPerTx) {
      return `Maximum per-transfer amount is ${formatVnd(DEFAULT_VND_LIMITS.transferMaxPerTx)}.`;
    }
    return '';
  }, [parsedAmount]);

  const isSelfEmail =
    recipientInput.trim().toLowerCase() === user.email.trim().toLowerCase() ||
    (wallet?.id && recipientInput.trim().toLowerCase() === wallet.id.toLowerCase());

  const canProceed =
    Boolean(recipientInput.trim()) &&
    !isSelfEmail &&
    parsedAmount !== null &&
    !amountError &&
    shortfall === 0n;

  const handleReviewClick = () => {
    if (!canProceed) return;
    showToast('Wallet transfers are coming soon');
  };

  return (
    <MotionPage className="mx-auto w-full max-w-[580px] px-4 py-6 md:px-6 md:py-8">
      {/* Header */}
      <MotionItem>
        <header className="mb-5 flex items-center gap-3">
          <motion.div whileHover={{ x: -2 }} whileTap={{ scale: 0.96 }} transition={FG_SPRING}>
            <Link
              to="/"
              className="inline-flex min-h-11 items-center gap-1.5 rounded-xl border border-line bg-surface-2 px-3 text-xs font-semibold whitespace-nowrap text-ink transition-colors hover:border-line-strong hover:bg-surface-3 sm:min-h-9"
            >
              <ArrowLeft size={14} />
              <span>Home</span>
            </Link>
          </motion.div>
          <h1 className="m-0 text-xl font-semibold tracking-tight text-ink">P2P Transfer</h1>
        </header>
      </MotionItem>

      {isFrozen ? (
        <MotionItem>
          <section className="fg-card flex flex-col items-center gap-4 p-7 text-center">
            <Lock size={26} className="text-danger" aria-hidden="true" />
            <div>
              <h2 className="m-0 text-base font-semibold text-ink">Wallet Currently Frozen</h2>
              <p className="mt-1.5 mb-0 max-w-[40ch] text-xs leading-relaxed text-muted">
                Outgoing transfers are locked while your wallet is frozen.
              </p>
            </div>
          </section>
        </MotionItem>
      ) : (
        <div className="flex flex-col gap-4">
          {/* MoMo 4-Step Progress Indicator */}
          <MotionItem>
            <ol
              aria-label="Transfer steps"
              className="tabular-mono grid grid-cols-4 gap-1.5 rounded-xl border border-line bg-surface p-2 text-center text-[10px] font-medium uppercase"
            >
              {['1. Recipient', '2. Amount', '3. Review', '4. Receipt'].map((step, idx) => (
                <li
                  key={step}
                  className={`rounded-lg px-1.5 py-1.5 ${
                    idx === 0
                      ? 'border border-accent-line bg-accent-soft text-accent'
                      : 'text-muted-subtle'
                  }`}
                >
                  {step}
                </li>
              ))}
            </ol>
          </MotionItem>

          <MotionItem>
            <PendingBeBanner
              description="Instant wallet-to-wallet transfers are coming soon. You can preview recipient details, amounts, and notes below."
            />
          </MotionItem>

          {linkedWalletId && (
            <MotionItem>
              <div className="rounded-xl border border-accent-line bg-accent-soft px-4 py-3 text-xs text-ink">
                <strong className="text-accent">Web Payment Link Detected:</strong> Pre-filled target
                Wallet ID <code className="tabular-mono">{linkedWalletId}</code>
                {initialAmount ? ` · ${formatVnd(initialAmount)}` : ''}.
              </div>
            </MotionItem>
          )}

          {/* Step 1 + Step 2 MoMo Transfer Card */}
          <MotionItem>
            <section className="fg-card flex flex-col gap-5 p-5 sm:p-6">
              {/* Recipient Input */}
              <div className="flex flex-col gap-2">
                <div className="flex items-baseline justify-between gap-2">
                  <label htmlFor="transfer-recipient" className="text-xs font-medium text-muted">
                    Recipient Email or Wallet ID
                  </label>
                  {isSelfEmail && (
                    <span role="alert" className="text-right text-xs font-medium text-danger">
                      Cannot send to yourself
                    </span>
                  )}
                </div>
                <div className="flex gap-2">
                  <input
                    id="transfer-recipient"
                    type="text"
                    maxLength={254}
                    placeholder="recipient@finguard.example"
                    value={recipientInput}
                    aria-invalid={Boolean(isSelfEmail)}
                    onChange={(e) => setRecipientInput(e.target.value)}
                    className={`min-h-11 min-w-0 flex-1 rounded-xl border bg-[var(--input-bg)] px-3.5 text-sm text-ink transition outline-none focus:ring-3 ${
                      isSelfEmail
                        ? 'border-danger focus:border-danger focus:ring-danger-soft'
                        : 'border-line-strong focus:border-accent focus:ring-accent-soft'
                    }`}
                  />
                  <Link
                    to="/qr/scan"
                    aria-label="Scan recipient QR code"
                    className="inline-grid h-11 w-11 shrink-0 place-items-center rounded-xl border border-line bg-surface-2 text-accent transition-colors hover:border-line-strong hover:bg-surface-3"
                  >
                    <ScanLine size={18} />
                  </Link>
                </div>
              </div>

              {/* Recent Recipients Strip */}
              <div className="rounded-xl border border-dashed border-line bg-bg px-3.5 py-3">
                <div className="flex items-center gap-1.5 text-[11px] font-semibold text-muted">
                  <Users size={13} className="text-accent" />
                  <span>Recent Contacts</span>
                </div>
                <p className="mt-1 mb-0 text-[11px] text-muted-subtle">
                  People you send money to will appear here for faster transfers.
                </p>
              </div>

              {/* Funding Source Row */}
              <div className="flex flex-wrap items-center justify-between gap-2 rounded-xl border border-line bg-bg px-3.5 py-3 text-xs">
                <div className="flex items-center gap-2.5">
                  <Wallet size={18} className="shrink-0 text-accent" aria-hidden="true" />
                  <div>
                    <div className="font-semibold text-ink">FinGuard VND Wallet</div>
                    <div className="tabular-mono text-[11px] text-muted">
                      Available: {formatVnd(currentBalance)}
                    </div>
                  </div>
                </div>
                <span className="tabular-mono rounded-full border border-success-line bg-success-soft px-2 py-0.5 text-[10px] font-medium text-success uppercase">
                  Free · 0 VND
                </span>
              </div>

              {/* Amount Input & Quick Chips */}
              <div className="flex flex-col gap-2">
                <div className="flex items-baseline justify-between gap-2">
                  <label htmlFor="transfer-amount" className="text-xs font-medium text-muted">
                    Transfer Amount (VND)
                  </label>
                  {amountError ? (
                    <span role="alert" className="text-right text-xs font-medium text-danger">
                      {amountError}
                    </span>
                  ) : shortfall > 0n ? (
                    <span role="alert" className="text-right text-xs font-medium text-warning">
                      Short by {formatVnd(shortfall)} ·{' '}
                      <Link
                        to={`/top-up?suggestedAmount=${shortfall.toString()}`}
                        className="font-semibold text-accent underline underline-offset-2"
                      >
                        Top Up →
                      </Link>
                    </span>
                  ) : null}
                </div>
                <div className="relative flex items-center">
                  <input
                    id="transfer-amount"
                    inputMode="numeric"
                    maxLength={15}
                    placeholder="100,000"
                    value={amountDigits ? formatVndNumber(amountDigits) : ''}
                    aria-invalid={Boolean(amountError || shortfall > 0n)}
                    onChange={(e) => setAmountDigits(e.target.value.replace(/\D/g, '').slice(0, 12))}
                    className={`tabular-mono min-h-13 w-full rounded-xl border bg-[var(--input-bg)] pr-22 pl-4 text-xl font-semibold tracking-tight text-ink transition outline-none focus:ring-3 ${
                      amountError
                        ? 'border-danger focus:border-danger focus:ring-danger-soft'
                        : 'border-line-strong focus:border-accent focus:ring-accent-soft'
                    }`}
                  />
                  <div className="absolute right-3 flex items-center gap-1.5">
                    {amountDigits && (
                      <button
                        type="button"
                        onClick={() => setAmountDigits('')}
                        aria-label="Clear amount"
                        className="inline-grid h-7 w-7 place-items-center rounded-lg text-muted hover:bg-surface-2 hover:text-ink"
                      >
                        <X size={14} />
                      </button>
                    )}
                    <span className="tabular-mono text-xs font-semibold text-muted">VND</span>
                  </div>
                </div>

                <div className="flex flex-wrap gap-1.5 pt-1" aria-label="Quick transfer amounts">
                  {QUICK_TRANSFER_AMOUNTS.map((chip) => {
                    const active = amountDigits === chip;
                    return (
                      <button
                        key={chip}
                        type="button"
                        onClick={() => setAmountDigits(chip)}
                        className={`tabular-mono min-h-9 rounded-lg border px-2.5 text-xs font-semibold transition-colors ${
                          active
                            ? 'border-accent bg-accent-soft text-accent'
                            : 'border-line bg-surface-2 text-ink hover:border-line-strong hover:bg-surface-3'
                        }`}
                      >
                        {formatVndNumber(chip)}
                      </button>
                    );
                  })}
                </div>
              </div>

              {/* Optional Memo + MoMo Quick Memo Pills (ADR-014) */}
              <div className="flex flex-col gap-2">
                <label
                  htmlFor="transfer-memo"
                  className="flex items-center justify-between text-xs font-medium text-muted"
                >
                  <span>Message (Optional)</span>
                  <span className="tabular-mono text-[11px]">{memo.length}/140</span>
                </label>
                <input
                  id="transfer-memo"
                  maxLength={140}
                  placeholder="Add a note (e.g., Lunch split)"
                  value={memo}
                  onChange={(e) => setMemo(e.target.value)}
                  className="min-h-11 w-full rounded-xl border border-line-strong bg-[var(--input-bg)] px-3.5 text-sm text-ink transition outline-none focus:border-accent focus:ring-3 focus:ring-accent-soft"
                />
                <div className="flex flex-wrap gap-1.5" aria-label="Quick memo suggestions">
                  {QUICK_MEMO_PILLS.map((pill) => (
                    <button
                      key={pill}
                      type="button"
                      onClick={() => setMemo(pill)}
                      className={`rounded-full border px-3 py-1 text-[11px] font-medium transition-colors ${
                        memo === pill
                          ? 'border-accent bg-accent-soft text-accent'
                          : 'border-line bg-surface-2 text-muted hover:text-ink'
                      }`}
                    >
                      {pill}
                    </button>
                  ))}
                </div>
              </div>

              <motion.button
                type="button"
                whileTap={{ scale: 0.98 }}
                disabled={!canProceed}
                onClick={handleReviewClick}
                className="inline-flex min-h-12 w-full items-center justify-center gap-2 rounded-xl bg-action px-4 text-sm font-semibold text-action-ink transition-colors hover:bg-action-hover disabled:opacity-45"
              >
                <Send size={16} />
                <span>Verify Recipient & Review</span>
                <span className="tabular-mono rounded border border-action-ink/25 px-1.5 py-0.5 text-[9px] uppercase">
                  Soon
                </span>
              </motion.button>
            </section>
          </MotionItem>
        </div>
      )}
    </MotionPage>
  );
}
