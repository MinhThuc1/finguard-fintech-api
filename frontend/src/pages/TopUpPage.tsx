import { ArrowLeft, Building2, Lock, PlusCircle, X } from 'lucide-react';
import { motion } from 'motion/react';
import { useMemo, useState } from 'react';
import { Link, useSearchParams } from 'react-router-dom';
import { FG_SPRING, MotionItem, MotionPage } from '../components/MotionPrimitives';
import { PendingBeBanner } from '../components/PendingBeBanner';
import { DEFAULT_VND_LIMITS, formatVnd, formatVndNumber } from '../lib/format';
import { useAuthStore } from '../store/auth.store';
import { useUiStore } from '../store/ui.store';

const QUICK_TOPUP_AMOUNTS = [
  '50000',
  '100000',
  '200000',
  '500000',
  '1000000',
  '2000000',
] as const;

export function TopUpPage() {
  const user = useAuthStore((s) => s.user);
  const showToast = useUiStore((s) => s.showToast);
  const [searchParams] = useSearchParams();

  const initialSuggested = (() => {
    const raw = (searchParams.get('suggestedAmount') ?? '').replace(/\D/g, '');
    if (!raw) return '';
    try {
      const val = BigInt(raw);
      return val > 0n ? val.toString() : '';
    } catch {
      return '';
    }
  })();

  const [amountDigits, setAmountDigits] = useState(initialSuggested);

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

  const validationMessage = useMemo(() => {
    if (parsedAmount === null) return '';
    if (parsedAmount < DEFAULT_VND_LIMITS.topUpMin) {
      return `Minimum top-up amount is ${formatVnd(DEFAULT_VND_LIMITS.topUpMin)}.`;
    }
    if (parsedAmount > DEFAULT_VND_LIMITS.topUpMax) {
      return `Maximum top-up amount is ${formatVnd(DEFAULT_VND_LIMITS.topUpMax)}.`;
    }
    return '';
  }, [parsedAmount]);

  const isAmountValid = parsedAmount !== null && !validationMessage;
  const projectedBalance = isAmountValid ? currentBalance + parsedAmount : currentBalance;

  const handleContinue = () => {
    if (!isAmountValid) return;
    showToast('Bank transfer top-ups are coming soon');
  };

  return (
    <MotionPage className="mx-auto w-full max-w-[560px] px-4 py-6 md:px-6 md:py-8">
      {/* Top Header */}
      <MotionItem>
        <header className="mb-5 flex items-center justify-between gap-3">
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
            <h1 className="m-0 text-xl font-semibold tracking-tight text-ink">Top Up Wallet</h1>
          </div>
          <span className="tabular-mono rounded-full border border-accent-line bg-accent-soft px-2.5 py-1 text-[10px] font-medium text-accent uppercase">
            SePay VietQR
          </span>
        </header>
      </MotionItem>

      {isFrozen ? (
        <MotionItem>
          <section className="fg-card flex flex-col items-center gap-4 p-7 text-center">
            <Lock size={26} className="text-danger" aria-hidden="true" />
            <div>
              <h2 className="m-0 text-base font-semibold text-ink">Wallet Currently Frozen</h2>
              <p className="mt-1.5 mb-0 max-w-[40ch] text-xs leading-relaxed text-muted">
                Top-ups are disabled while your wallet is frozen. You can still view your balance,
                Receive QR, and Activity history.
              </p>
            </div>
          </section>
        </MotionItem>
      ) : (
        <div className="flex flex-col gap-4">
          <MotionItem>
            <PendingBeBanner
              description="Bank transfer top-ups are coming soon. You can preview amounts, fees, and your projected balance below."
            />
          </MotionItem>

          {/* MoMo-Style Funding Channel & Current Balance Card */}
          <MotionItem>
            <section className="fg-card flex flex-col gap-5 p-5 sm:p-6">
              <div className="flex items-center justify-between gap-3 rounded-xl border border-line bg-bg px-3.5 py-3">
                <div className="flex items-center gap-3">
                  <Building2 size={20} className="shrink-0 text-accent" aria-hidden="true" />
                  <div className="min-w-0">
                    <div className="text-xs font-semibold text-ink">
                      SePay Bank Transfer / VietQR
                    </div>
                    <div className="tabular-mono text-[11px] text-muted">
                      Current balance: {formatVnd(currentBalance)}
                    </div>
                  </div>
                </div>
                <span className="tabular-mono rounded-full border border-success-line bg-success-soft px-2 py-0.5 text-[10px] font-medium text-success uppercase">
                  0 VND Fee
                </span>
              </div>

              {/* Centered VND Amount Input */}
              <div className="flex flex-col gap-2">
                <div className="flex items-baseline justify-between gap-2">
                  <label htmlFor="topup-amount" className="text-xs font-medium text-muted">
                    Top-Up Amount (VND)
                  </label>
                  {validationMessage && (
                    <span role="alert" className="text-right text-xs font-medium text-danger">
                      {validationMessage}
                    </span>
                  )}
                </div>
                <div className="relative flex items-center">
                  <input
                    id="topup-amount"
                    inputMode="numeric"
                    maxLength={15}
                    placeholder="500,000"
                    value={amountDigits ? formatVndNumber(amountDigits) : ''}
                    aria-invalid={Boolean(validationMessage)}
                    onChange={(e) => setAmountDigits(e.target.value.replace(/\D/g, '').slice(0, 12))}
                    className={`tabular-mono min-h-14 w-full rounded-xl border bg-[var(--input-bg)] pr-22 pl-4 text-2xl font-semibold tracking-tight text-ink transition outline-none focus:ring-3 ${
                      validationMessage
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
                        className="inline-grid h-7 w-7 place-items-center rounded-lg text-muted transition hover:bg-surface-2 hover:text-ink"
                      >
                        <X size={14} />
                      </button>
                    )}
                    <span className="tabular-mono text-xs font-semibold text-muted">VND</span>
                  </div>
                </div>
              </div>

              {/* MoMo 3x2 Quick Amount Chips */}
              <div className="grid grid-cols-3 gap-2" aria-label="Quick top-up amounts">
                {QUICK_TOPUP_AMOUNTS.map((chip) => {
                  const selected = amountDigits === chip;
                  return (
                    <motion.button
                      key={chip}
                      type="button"
                      whileTap={{ scale: 0.97 }}
                      transition={FG_SPRING}
                      onClick={() => setAmountDigits(chip)}
                      className={`tabular-mono min-h-11 rounded-xl border px-2 text-xs font-semibold transition-colors sm:min-h-10 ${
                        selected
                          ? 'border-accent bg-accent-soft text-accent'
                          : 'border-line bg-surface-2 text-ink hover:border-line-strong hover:bg-surface-3'
                      }`}
                    >
                      {formatVndNumber(chip)}
                    </motion.button>
                  );
                })}
              </div>

              {/* Bounds & Projected Balance Strip */}
              <div className="overflow-hidden rounded-xl border border-line bg-bg text-xs">
                <div className="flex items-center justify-between gap-2 border-b border-line px-3.5 py-2.5">
                  <span className="text-muted">Order Bounds</span>
                  <span className="tabular-mono font-medium text-ink">
                    {formatVnd(DEFAULT_VND_LIMITS.topUpMin)} – {formatVnd(DEFAULT_VND_LIMITS.topUpMax)}
                  </span>
                </div>
                <div className="flex items-center justify-between gap-2 border-b border-line px-3.5 py-2.5">
                  <span className="text-muted">Processing Fee</span>
                  <span className="tabular-mono font-medium text-success">0 VND</span>
                </div>
                <div className="flex items-center justify-between gap-2 px-3.5 py-2.5">
                  <span className="text-muted">Projected Balance</span>
                  <span className="tabular-mono font-semibold text-ink">
                    {formatVnd(projectedBalance)}
                  </span>
                </div>
              </div>

              <motion.button
                type="button"
                whileTap={{ scale: 0.98 }}
                disabled={!isAmountValid}
                onClick={handleContinue}
                className="inline-flex min-h-12 w-full items-center justify-center gap-2 rounded-xl bg-action px-4 text-sm font-semibold text-action-ink transition-colors hover:bg-action-hover disabled:opacity-45"
              >
                <PlusCircle size={16} />
                <span>Continue to Payment Instructions</span>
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
