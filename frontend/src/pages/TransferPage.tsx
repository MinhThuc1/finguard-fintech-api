import {
  ArrowLeft,
  CheckCircle2,
  Lock,
  ScanLine,
  Send,
  Wallet,
  X,
} from 'lucide-react';
import { motion } from 'motion/react';
import { useMemo, useState } from 'react';
import { Link, useSearchParams } from 'react-router-dom';
import { FG_SPRING, MotionItem, MotionPage } from '../components/MotionPrimitives';
import {
  executeTransfer,
  extractApiErrorMessage,
  lookupTransferRecipient,
} from '../lib/finguard-api';
import { DEFAULT_VND_LIMITS, formatVnd, formatVndNumber } from '../lib/format';
import { useAuthStore } from '../store/auth.store';
import { useUiStore } from '../store/ui.store';
import type { TransferRecipient, TransferResult } from '../types';

const QUICK_TRANSFER_AMOUNTS = ['50000', '100000', '200000', '500000', '1000000'] as const;
const QUICK_MEMO_PILLS = ['Lunch', 'Coffee', 'Split bill', 'Rent'] as const;
const UUID_REGEX = /^[0-9a-f]{8}-[0-9a-f]{4}-4[0-9a-f]{3}-[89ab][0-9a-f]{3}-[0-9a-f]{12}$/i;

export function TransferPage() {
  const user = useAuthStore((s) => s.user);
  const isStubSession = useAuthStore((s) => s.isStubSession);
  const setUser = useAuthStore((s) => s.setUser);
  const showToast = useUiStore((s) => s.showToast);
  const [searchParams] = useSearchParams();

  const linkedWalletId = searchParams.get('walletId') ?? '';
  const initialAmount = (searchParams.get('amount') ?? '').replace(/\D/g, '');
  const initialNote = (searchParams.get('note') ?? '').slice(0, 140);

  const [recipientInput, setRecipientInput] = useState(linkedWalletId);
  const [amountDigits, setAmountDigits] = useState(initialAmount);
  const [memo, setMemo] = useState(initialNote);

  const [step, setStep] = useState<'form' | 'review' | 'receipt'>('form');
  const [loadingLookup, setLoadingLookup] = useState(false);
  const [submittingTransfer, setSubmittingTransfer] = useState(false);
  const [apiError, setApiError] = useState('');
  const [verifiedRecipient, setVerifiedRecipient] = useState<TransferRecipient | null>(null);
  const [transferResult, setTransferResult] = useState<TransferResult | null>(null);
  const [idempotencyKey, setIdempotencyKey] = useState(() => crypto.randomUUID());

  const wallet = user?.wallet;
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

  if (!user) return null;

  const isSelfTarget =
    recipientInput.trim().toLowerCase() === user.email.trim().toLowerCase() ||
    (wallet?.id && recipientInput.trim().toLowerCase() === wallet.id.toLowerCase());

  const canProceed =
    Boolean(recipientInput.trim()) &&
    !isSelfTarget &&
    parsedAmount !== null &&
    !amountError &&
    shortfall === 0n;

  const activeStepIndex = step === 'form' ? 1 : step === 'review' ? 2 : 3;

  const handleLookupAndReview = async () => {
    if (!canProceed || loadingLookup) return;
    if (isStubSession) {
      showToast('Sign in with a real account to send P2P transfers');
      return;
    }

    const trimmed = recipientInput.trim();
    const params = UUID_REGEX.test(trimmed)
      ? { walletId: trimmed }
      : { email: trimmed.toLowerCase() };

    setLoadingLookup(true);
    setApiError('');
    try {
      const res = await lookupTransferRecipient(params);
      setVerifiedRecipient(res.recipient);
      setIdempotencyKey(crypto.randomUUID());
      setStep('review');
    } catch (err) {
      setApiError(extractApiErrorMessage(err, 'Recipient not found or unavailable'));
    } finally {
      setLoadingLookup(false);
    }
  };

  const handleConfirmTransfer = async () => {
    if (!verifiedRecipient || !parsedAmount || submittingTransfer) return;
    setSubmittingTransfer(true);
    setApiError('');

    try {
      const res = await executeTransfer({
        receiverWalletId: verifiedRecipient.walletId,
        amount: amountDigits,
        ...(memo.trim() ? { note: memo.trim() } : {}),
        idempotencyKey,
      });

      setTransferResult(res.transfer);
      if (wallet) {
        setUser({
          ...user,
          wallet: { ...wallet, balance: res.transfer.balanceAfter },
        });
      }
      setStep('receipt');
      showToast('Transfer completed');
    } catch (err) {
      setApiError(extractApiErrorMessage(err, 'Transfer failed'));
    } finally {
      setSubmittingTransfer(false);
    }
  };

  const handleResetTransfer = () => {
    setRecipientInput('');
    setAmountDigits('');
    setMemo('');
    setVerifiedRecipient(null);
    setTransferResult(null);
    setApiError('');
    setIdempotencyKey(crypto.randomUUID());
    setStep('form');
  };

  return (
    <MotionPage className="mx-auto w-full max-w-[580px] px-4 py-6 md:px-6 md:py-8">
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
          <MotionItem>
            <ol
              aria-label="Transfer steps"
              className="tabular-mono grid grid-cols-4 gap-1.5 rounded-xl border border-line bg-surface p-2 text-center text-[10px] font-medium uppercase"
            >
              {['1. Recipient', '2. Amount', '3. Review', '4. Receipt'].map((label, idx) => (
                <li
                  key={label}
                  className={`rounded-lg px-1.5 py-1.5 ${
                    idx <= activeStepIndex
                      ? 'border border-accent-line bg-accent-soft text-accent'
                      : 'text-muted-subtle'
                  }`}
                >
                  {label}
                </li>
              ))}
            </ol>
          </MotionItem>

          {step === 'receipt' && transferResult ? (
            <MotionItem>
              <section className="fg-card flex flex-col gap-5 p-6">
                <div className="flex flex-col items-center gap-2 text-center">
                  <CheckCircle2 size={36} className="text-success" />
                  <h2 className="m-0 text-lg font-semibold text-ink">Transfer Successful</h2>
                  <div className="tabular-mono text-2xl font-bold text-ink">
                    {formatVnd(transferResult.amount)}
                  </div>
                </div>

                <div className="flex flex-col gap-2.5 rounded-xl border border-line bg-bg p-4 text-xs">
                  <div className="flex items-center justify-between gap-2">
                    <span className="text-muted">Recipient</span>
                    <span className="font-semibold text-ink">
                      {transferResult.receiver.fullName}
                    </span>
                  </div>
                  <div className="flex items-center justify-between gap-2">
                    <span className="text-muted">Recipient Email</span>
                    <span className="tabular-mono text-ink">{transferResult.receiver.email}</span>
                  </div>
                  {transferResult.note && (
                    <div className="flex items-center justify-between gap-2">
                      <span className="text-muted">Note</span>
                      <span className="text-ink">{transferResult.note}</span>
                    </div>
                  )}
                  <div className="flex items-center justify-between gap-2">
                    <span className="text-muted">New Balance</span>
                    <span className="tabular-mono font-semibold text-success">
                      {formatVnd(transferResult.balanceAfter)}
                    </span>
                  </div>
                  <div className="flex items-center justify-between gap-2">
                    <span className="text-muted">Transfer ID</span>
                    <span className="tabular-mono text-[11px] text-muted">
                      {transferResult.id}
                    </span>
                  </div>
                </div>

                <div className="grid grid-cols-2 gap-2.5">
                  <button
                    type="button"
                    onClick={handleResetTransfer}
                    className="inline-flex min-h-11 items-center justify-center rounded-xl border border-line bg-surface-2 px-4 text-xs font-semibold text-ink hover:bg-surface-3"
                  >
                    Send Another
                  </button>
                  <Link
                    to="/"
                    className="inline-flex min-h-11 items-center justify-center rounded-xl bg-action px-4 text-xs font-semibold text-action-ink hover:bg-action-hover"
                  >
                    Back to Home
                  </Link>
                </div>
              </section>
            </MotionItem>
          ) : step === 'review' && verifiedRecipient ? (
            <MotionItem>
              <section className="fg-card flex flex-col gap-5 p-6">
                <div>
                  <h2 className="m-0 text-base font-semibold text-ink">Review Transfer</h2>
                  <p className="mt-1 mb-0 text-xs text-muted">
                    Verify recipient details before confirming this instant transfer.
                  </p>
                </div>

                <div className="flex flex-col gap-2.5 rounded-xl border border-line bg-bg p-4 text-xs">
                  <div className="flex items-center justify-between gap-2">
                    <span className="text-muted">Recipient</span>
                    <span className="font-semibold text-ink">{verifiedRecipient.fullName}</span>
                  </div>
                  <div className="flex items-center justify-between gap-2">
                    <span className="text-muted">Email</span>
                    <span className="tabular-mono text-ink">{verifiedRecipient.email}</span>
                  </div>
                  <div className="flex items-center justify-between gap-2">
                    <span className="text-muted">Wallet ID</span>
                    <span className="tabular-mono text-[11px] text-muted">
                      {verifiedRecipient.walletId}
                    </span>
                  </div>
                  <div className="flex items-center justify-between gap-2 border-t border-line pt-2.5">
                    <span className="text-muted">Amount</span>
                    <span className="tabular-mono text-base font-bold text-accent">
                      {formatVnd(amountDigits)}
                    </span>
                  </div>
                  {memo.trim() && (
                    <div className="flex items-center justify-between gap-2">
                      <span className="text-muted">Note</span>
                      <span className="text-ink">{memo.trim()}</span>
                    </div>
                  )}
                </div>

                {apiError && (
                  <p role="alert" className="m-0 text-xs font-medium text-danger">
                    {apiError}
                  </p>
                )}

                <div className="grid grid-cols-2 gap-2.5">
                  <button
                    type="button"
                    disabled={submittingTransfer}
                    onClick={() => {
                      setApiError('');
                      setStep('form');
                    }}
                    className="inline-flex min-h-11 items-center justify-center rounded-xl border border-line bg-surface-2 px-4 text-xs font-semibold text-ink hover:bg-surface-3 disabled:opacity-50"
                  >
                    Back & Edit
                  </button>
                  <button
                    type="button"
                    disabled={submittingTransfer}
                    onClick={() => void handleConfirmTransfer()}
                    className="inline-flex min-h-11 items-center justify-center gap-2 rounded-xl bg-action px-4 text-xs font-semibold text-action-ink hover:bg-action-hover disabled:opacity-50"
                  >
                    <Send size={14} />
                    <span>{submittingTransfer ? 'Sending...' : 'Confirm & Send'}</span>
                  </button>
                </div>
              </section>
            </MotionItem>
          ) : (
            <>
              {linkedWalletId && (
                <MotionItem>
                  <div className="rounded-xl border border-accent-line bg-accent-soft px-4 py-3 text-xs text-ink">
                    <strong className="text-accent">Web Payment Link Detected:</strong> Pre-filled
                    target Wallet ID <code className="tabular-mono">{linkedWalletId}</code>
                    {initialAmount ? ` · ${formatVnd(initialAmount)}` : ''}.
                  </div>
                </MotionItem>
              )}

              <MotionItem>
                <section className="fg-card flex flex-col gap-5 p-5 sm:p-6">
                  <div className="flex flex-col gap-2">
                    <div className="flex items-center justify-between gap-2">
                      <label htmlFor="transfer-recipient" className="text-xs font-medium text-muted">
                        Recipient (Email or Wallet ID)
                      </label>
                      <Link
                        to="/qr/scan"
                        className="inline-flex items-center gap-1 text-[11px] font-semibold text-accent hover:underline"
                      >
                        <ScanLine size={12} />
                        <span>Scan QR</span>
                      </Link>
                    </div>
                    <input
                      id="transfer-recipient"
                      type="text"
                      placeholder="minh@example.com or wallet UUID"
                      value={recipientInput}
                      onChange={(e) => {
                        setApiError('');
                        setRecipientInput(e.target.value);
                      }}
                      className="w-full rounded-xl border border-line bg-bg px-3.5 py-2.5 text-sm text-ink placeholder:text-muted-subtle focus:border-accent focus:outline-none"
                    />
                    {isSelfTarget && (
                      <p role="alert" className="m-0 text-xs font-medium text-danger">
                        You cannot transfer money to your own account.
                      </p>
                    )}
                  </div>

                  <div className="flex flex-col gap-2">
                    <div className="flex items-baseline justify-between gap-2">
                      <label htmlFor="transfer-amount" className="text-xs font-medium text-muted">
                        Amount (VND)
                      </label>
                      <span className="tabular-mono inline-flex items-center gap-1 text-[11px] text-muted">
                        <Wallet size={12} />
                        Available: {formatVnd(currentBalance)}
                      </span>
                    </div>
                    <div className="relative flex items-center">
                      <input
                        id="transfer-amount"
                        inputMode="numeric"
                        maxLength={15}
                        placeholder="250,000"
                        value={amountDigits ? formatVndNumber(amountDigits) : ''}
                        onChange={(e) => {
                          setApiError('');
                          setAmountDigits(e.target.value.replace(/\D/g, ''));
                        }}
                        className="tabular-mono w-full rounded-xl border border-line bg-bg py-3 pr-20 pl-4 text-2xl font-semibold text-ink placeholder:text-muted-subtle focus:border-accent focus:outline-none"
                      />
                      {amountDigits && (
                        <button
                          type="button"
                          onClick={() => setAmountDigits('')}
                          aria-label="Clear amount"
                          className="absolute right-12 inline-grid h-7 w-7 place-items-center rounded-lg text-muted transition-colors hover:bg-surface-2 hover:text-ink"
                        >
                          <X size={14} />
                        </button>
                      )}
                      <span className="tabular-mono pointer-events-none absolute right-4 text-xs font-semibold text-muted">
                        VND
                      </span>
                    </div>

                    {amountError && (
                      <p role="alert" className="m-0 text-xs font-medium text-danger">
                        {amountError}
                      </p>
                    )}

                    {shortfall > 0n && (
                      <div className="flex flex-wrap items-center justify-between gap-2 rounded-xl border border-danger-line bg-danger-soft px-3.5 py-2.5 text-xs">
                        <span className="font-medium text-danger">
                          Insufficient balance (short {formatVnd(shortfall)})
                        </span>
                        <Link
                          to={`/top-up?suggestedAmount=${shortfall.toString()}`}
                          className="font-semibold text-accent underline"
                        >
                          Top Up Now
                        </Link>
                      </div>
                    )}

                    <div className="grid grid-cols-5 gap-1.5 pt-1">
                      {QUICK_TRANSFER_AMOUNTS.map((preset) => (
                        <button
                          key={preset}
                          type="button"
                          onClick={() => {
                            setApiError('');
                            setAmountDigits(preset);
                          }}
                          className={`tabular-mono min-h-9 rounded-lg border px-1 text-[11px] font-semibold transition-colors ${
                            amountDigits === preset
                              ? 'border-accent-line bg-accent-soft text-accent'
                              : 'border-line bg-surface-2 text-ink hover:bg-surface-3'
                          }`}
                        >
                          {formatVndNumber(preset)}
                        </button>
                      ))}
                    </div>
                  </div>

                  <div className="flex flex-col gap-2">
                    <div className="flex items-center justify-between text-xs">
                      <label htmlFor="transfer-memo" className="font-medium text-muted">
                        Note (Optional)
                      </label>
                      <span className="tabular-mono text-[11px] text-muted-subtle">
                        {memo.length}/140
                      </span>
                    </div>
                    <input
                      id="transfer-memo"
                      type="text"
                      maxLength={140}
                      placeholder="Lunch split, coffee, etc."
                      value={memo}
                      onChange={(e) => setMemo(e.target.value)}
                      className="w-full rounded-xl border border-line bg-bg px-3.5 py-2.5 text-sm text-ink placeholder:text-muted-subtle focus:border-accent focus:outline-none"
                    />
                    <div className="flex flex-wrap gap-1.5">
                      {QUICK_MEMO_PILLS.map((pill) => (
                        <button
                          key={pill}
                          type="button"
                          onClick={() => setMemo(pill)}
                          className="rounded-full border border-line bg-surface-2 px-2.5 py-1 text-[11px] text-muted transition-colors hover:border-accent-line hover:text-ink"
                        >
                          {pill}
                        </button>
                      ))}
                    </div>
                  </div>

                  {apiError && (
                    <p role="alert" className="m-0 text-xs font-medium text-danger">
                      {apiError}
                    </p>
                  )}

                  <motion.button
                    type="button"
                    disabled={!canProceed || loadingLookup}
                    whileHover={canProceed ? { y: -1 } : undefined}
                    whileTap={canProceed ? { scale: 0.985 } : undefined}
                    transition={FG_SPRING}
                    onClick={() => void handleLookupAndReview()}
                    className="inline-flex min-h-12 w-full items-center justify-center gap-2 rounded-xl bg-action px-5 text-sm font-semibold text-action-ink transition-colors hover:bg-action-hover disabled:cursor-not-allowed disabled:opacity-45"
                  >
                    <Send size={15} />
                    <span>{loadingLookup ? 'Verifying Recipient...' : 'Review Transfer'}</span>
                  </motion.button>
                </section>
              </MotionItem>
            </>
          )}
        </div>
      )}
    </MotionPage>
  );
}
