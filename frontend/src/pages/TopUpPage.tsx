import {
  ArrowLeft,
  Building2,
  CheckCircle2,
  Copy,
  Lock,
  PlusCircle,
  RefreshCw,
  X,
  XCircle,
} from 'lucide-react';
import { motion } from 'motion/react';
import { useCallback, useEffect, useMemo, useState } from 'react';
import { Link, useSearchParams } from 'react-router-dom';
import { FG_SPRING, MotionItem, MotionPage } from '../components/MotionPrimitives';
import {
  cancelPaymentOrder,
  createTopUpOrder,
  extractApiErrorMessage,
  fetchPaymentById,
  fetchWalletSummary,
} from '../lib/finguard-api';
import { DEFAULT_VND_LIMITS, formatVnd, formatVndNumber } from '../lib/format';
import { useAuthStore } from '../store/auth.store';
import { useUiStore } from '../store/ui.store';
import type { PaymentOrder } from '../types';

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
  const isStubSession = useAuthStore((s) => s.isStubSession);
  const setUser = useAuthStore((s) => s.setUser);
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
  const [submitting, setSubmitting] = useState(false);
  const [polling, setPolling] = useState(false);
  const [cancelling, setCancelling] = useState(false);
  const [errorMessage, setErrorMessage] = useState('');
  const [activeOrder, setActiveOrder] = useState<PaymentOrder | null>(null);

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

  const syncWalletAfterPaid = useCallback(async () => {
    if (isStubSession) return;
    try {
      const summary = await fetchWalletSummary();
      const currentUser = useAuthStore.getState().user;
      if (currentUser) {
        setUser({ ...currentUser, wallet: summary.wallet });
      }
    } catch {
      // Ignore silent sync error
    }
  }, [isStubSession, setUser]);

  const refreshOrderStatus = useCallback(
    async (orderId: string, manual = false) => {
      if (manual) setPolling(true);
      try {
        const res = await fetchPaymentById(orderId);
        setActiveOrder(res.payment);
        if (res.payment.status === 'PAID') {
          await syncWalletAfterPaid();
          showToast('Top-up settled! Wallet balance updated.');
        } else if (manual) {
          showToast(`Payment status: ${res.payment.status}`);
        }
      } catch (err) {
        if (manual) {
          showToast(extractApiErrorMessage(err, 'Unable to refresh payment status'));
        }
      } finally {
        if (manual) setPolling(false);
      }
    },
    [showToast, syncWalletAfterPaid],
  );

  useEffect(() => {
    if (!activeOrder) return;
    if (activeOrder.status !== 'PENDING' && activeOrder.status !== 'CREATED') return;

    const timer = window.setInterval(() => {
      void refreshOrderStatus(activeOrder.id, false);
    }, 4000);

    return () => window.clearInterval(timer);
  }, [activeOrder, refreshOrderStatus]);

  if (!user) return null;

  const handleContinue = async () => {
    if (!isAmountValid || submitting) return;
    if (isStubSession) {
      showToast('Sign in with a real account to create a SePay top-up order');
      return;
    }

    setSubmitting(true);
    setErrorMessage('');
    try {
      const res = await createTopUpOrder({
        amount: amountDigits,
        idempotencyKey: crypto.randomUUID(),
      });
      setActiveOrder(res.payment);
      showToast('SePay VietQR order created');
    } catch (err) {
      setErrorMessage(extractApiErrorMessage(err, 'Failed to create top-up order'));
    } finally {
      setSubmitting(false);
    }
  };

  const handleCancelOrder = async () => {
    if (!activeOrder || cancelling) return;
    setCancelling(true);
    try {
      const res = await cancelPaymentOrder(activeOrder.id);
      setActiveOrder(res.payment);
      showToast('Top-up order cancelled');
    } catch (err) {
      showToast(extractApiErrorMessage(err, 'Unable to cancel order'));
      await refreshOrderStatus(activeOrder.id, false);
    } finally {
      setCancelling(false);
    }
  };

  const handleCopy = async (value: string, label: string) => {
    try {
      await navigator.clipboard.writeText(value);
      showToast(`${label} copied`);
    } catch {
      showToast('Copy unavailable in this browser');
    }
  };

  return (
    <MotionPage className="mx-auto w-full max-w-[560px] px-4 py-6 md:px-6 md:py-8">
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
      ) : activeOrder ? (
        <MotionItem>
          <section className="fg-card flex flex-col gap-5 p-5 sm:p-6">
            <div className="flex items-center justify-between gap-2">
              <div>
                <div className="text-xs text-muted">Order Code</div>
                <div className="tabular-mono text-sm font-semibold text-ink">
                  {activeOrder.orderCode}
                </div>
              </div>
              <span
                className={`tabular-mono rounded-full border px-2.5 py-1 text-[10px] font-semibold uppercase ${
                  activeOrder.status === 'PAID'
                    ? 'border-success-line bg-success-soft text-success'
                    : activeOrder.status === 'PENDING' || activeOrder.status === 'CREATED'
                      ? 'border-accent-line bg-accent-soft text-accent'
                      : 'border-danger-line bg-danger-soft text-danger'
                }`}
              >
                {activeOrder.status}
              </span>
            </div>

            {activeOrder.status === 'PAID' ? (
              <div className="flex flex-col items-center gap-3 rounded-xl border border-success-line bg-success-soft p-5 text-center">
                <CheckCircle2 size={32} className="text-success" />
                <div>
                  <div className="text-base font-semibold text-ink">Top-Up Confirmed</div>
                  <div className="tabular-mono mt-1 text-lg font-bold text-success">
                    +{formatVnd(activeOrder.amount)}
                  </div>
                </div>
                <div className="mt-2 flex flex-wrap gap-2">
                  <Link
                    to="/"
                    className="inline-flex min-h-10 items-center rounded-xl bg-action px-4 text-xs font-semibold text-action-ink"
                  >
                    Back to Home
                  </Link>
                  <button
                    type="button"
                    onClick={() => {
                      setActiveOrder(null);
                      setAmountDigits('');
                    }}
                    className="inline-flex min-h-10 items-center rounded-xl border border-line bg-surface-2 px-4 text-xs font-semibold text-ink"
                  >
                    New Top-Up
                  </button>
                </div>
              </div>
            ) : activeOrder.status === 'CANCELLED' ||
              activeOrder.status === 'EXPIRED' ||
              activeOrder.status === 'FAILED' ? (
              <div className="flex flex-col items-center gap-3 rounded-xl border border-danger-line bg-danger-soft p-5 text-center">
                <XCircle size={32} className="text-danger" />
                <div>
                  <div className="text-base font-semibold text-ink">
                    Order {activeOrder.status}
                  </div>
                  <p className="mt-1 mb-0 text-xs text-muted">
                    This payment order is no longer active. Create a new order to top up.
                  </p>
                </div>
                <button
                  type="button"
                  onClick={() => setActiveOrder(null)}
                  className="inline-flex min-h-10 items-center rounded-xl bg-action px-4 text-xs font-semibold text-action-ink"
                >
                  Create New Order
                </button>
              </div>
            ) : (
              <>
                {activeOrder.qrCodeUrl && (
                  <div className="flex flex-col items-center gap-2 rounded-xl border border-line bg-white p-4">
                    <img
                      src={activeOrder.qrCodeUrl}
                      alt={`VietQR for ${activeOrder.orderCode}`}
                      className="h-52 w-52 object-contain"
                    />
                  </div>
                )}

                <div className="flex flex-col gap-2 rounded-xl border border-line bg-bg p-3.5 text-xs">
                  <div className="flex items-center justify-between gap-2">
                    <span className="text-muted">Amount</span>
                    <span className="tabular-mono font-semibold text-ink">
                      {formatVnd(activeOrder.amount)}
                    </span>
                  </div>
                  <div className="flex items-center justify-between gap-2">
                    <span className="text-muted">Bank</span>
                    <span className="font-medium text-ink">{activeOrder.bankName}</span>
                  </div>
                  <div className="flex items-center justify-between gap-2">
                    <span className="text-muted">Account Name</span>
                    <span className="font-medium text-ink">{activeOrder.accountName}</span>
                  </div>
                  <div className="flex items-center justify-between gap-2">
                    <span className="text-muted">Virtual Account</span>
                    <button
                      type="button"
                      onClick={() =>
                        void handleCopy(activeOrder.vaNumber ?? activeOrder.orderCode, 'VA number')
                      }
                      className="tabular-mono inline-flex items-center gap-1 font-semibold text-accent"
                    >
                      <span>{activeOrder.vaNumber ?? activeOrder.orderCode}</span>
                      <Copy size={12} />
                    </button>
                  </div>
                  <div className="flex items-center justify-between gap-2">
                    <span className="text-muted">Transfer Content</span>
                    <button
                      type="button"
                      onClick={() => void handleCopy(activeOrder.orderCode, 'Order code')}
                      className="tabular-mono inline-flex items-center gap-1 font-semibold text-accent"
                    >
                      <span>{activeOrder.orderCode}</span>
                      <Copy size={12} />
                    </button>
                  </div>
                  {activeOrder.expiresAt && (
                    <div className="flex items-center justify-between gap-2">
                      <span className="text-muted">Expires At</span>
                      <span className="tabular-mono text-ink">
                        {new Date(activeOrder.expiresAt).toLocaleTimeString()}
                      </span>
                    </div>
                  )}
                </div>

                <div className="grid grid-cols-2 gap-2.5">
                  <button
                    type="button"
                    disabled={polling}
                    onClick={() => void refreshOrderStatus(activeOrder.id, true)}
                    className="inline-flex min-h-11 items-center justify-center gap-1.5 rounded-xl border border-line bg-surface-2 px-4 text-xs font-semibold text-ink transition-colors hover:bg-surface-3 disabled:opacity-50"
                  >
                    <RefreshCw size={14} className={polling ? 'animate-spin' : ''} />
                    <span>{polling ? 'Checking...' : 'Refresh Status'}</span>
                  </button>
                  <button
                    type="button"
                    disabled={cancelling}
                    onClick={() => void handleCancelOrder()}
                    className="inline-flex min-h-11 items-center justify-center gap-1.5 rounded-xl border border-danger-line bg-danger-soft px-4 text-xs font-semibold text-danger transition-colors disabled:opacity-50"
                  >
                    <X size={14} />
                    <span>{cancelling ? 'Cancelling...' : 'Cancel Order'}</span>
                  </button>
                </div>
              </>
            )}
          </section>
        </MotionItem>
      ) : (
        <div className="flex flex-col gap-4">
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

              <div className="flex flex-col gap-2">
                <div className="flex items-baseline justify-between gap-2">
                  <label htmlFor="topup-amount" className="text-xs font-medium text-muted">
                    Top-Up Amount (VND)
                  </label>
                  {(validationMessage || errorMessage) && (
                    <span role="alert" className="text-right text-xs font-medium text-danger">
                      {errorMessage || validationMessage}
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
                    onChange={(e) => {
                      setErrorMessage('');
                      setAmountDigits(e.target.value.replace(/\D/g, ''));
                    }}
                    className="tabular-mono w-full rounded-xl border border-line bg-bg py-3.5 pr-20 pl-4 text-2xl font-semibold text-ink placeholder:text-muted-subtle focus:border-accent focus:outline-none"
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
                <div className="tabular-mono flex flex-wrap items-center justify-between gap-2 text-[11px] text-muted-subtle">
                  <span>Min {formatVnd(DEFAULT_VND_LIMITS.topUpMin)}</span>
                  <span>Max {formatVnd(DEFAULT_VND_LIMITS.topUpMax)}</span>
                </div>
              </div>

              <div>
                <div className="mb-2 text-[11px] font-medium text-muted">Quick Amounts</div>
                <div className="grid grid-cols-3 gap-2">
                  {QUICK_TOPUP_AMOUNTS.map((preset) => {
                    const selected = amountDigits === preset;
                    return (
                      <motion.button
                        key={preset}
                        type="button"
                        whileTap={{ scale: 0.97 }}
                        transition={FG_SPRING}
                        onClick={() => {
                          setErrorMessage('');
                          setAmountDigits(preset);
                        }}
                        className={`tabular-mono min-h-10 rounded-xl border px-2 text-xs font-semibold transition-colors ${
                          selected
                            ? 'border-accent-line bg-accent-soft text-accent'
                            : 'border-line bg-surface-2 text-ink hover:border-line-strong hover:bg-surface-3'
                        }`}
                      >
                        {formatVndNumber(preset)}
                      </motion.button>
                    );
                  })}
                </div>
              </div>

              <div className="flex flex-col gap-2 rounded-xl border border-line bg-bg p-3.5 text-xs">
                <div className="flex items-center justify-between">
                  <span className="text-muted">Projected Balance</span>
                  <span className="tabular-mono font-semibold text-ink">
                    {formatVnd(projectedBalance)}
                  </span>
                </div>
              </div>

              <motion.button
                type="button"
                disabled={!isAmountValid || submitting}
                whileHover={isAmountValid ? { y: -1 } : undefined}
                whileTap={isAmountValid ? { scale: 0.985 } : undefined}
                transition={FG_SPRING}
                onClick={() => void handleContinue()}
                className="inline-flex min-h-12 w-full items-center justify-center gap-2 rounded-xl bg-action px-5 text-sm font-semibold text-action-ink transition-colors hover:bg-action-hover disabled:cursor-not-allowed disabled:opacity-45"
              >
                <PlusCircle size={16} />
                <span>{submitting ? 'Generating VietQR...' : 'Generate SePay VietQR'}</span>
              </motion.button>
            </section>
          </MotionItem>
        </div>
      )}
    </MotionPage>
  );
}
