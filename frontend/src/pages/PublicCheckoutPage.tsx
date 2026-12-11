import {
  AlertCircle,
  ArrowRight,
  CheckCircle2,
  Clock3,
  FlaskConical,
  Loader2,
  Lock,
  Radio,
  XCircle,
} from 'lucide-react';
import { useEffect, useState } from 'react';
import { useParams } from 'react-router-dom';
import { ThemeToggleButton } from '../components/AppShell';
import { BrandLockup } from '../components/BrandMark';
import { fetchPublicCheckout, startPublicCheckout } from '../lib/flowguard-api';
import {
  getIntentStatusPresentation,
  getPaymentRailLabel,
  isAllowedSePayCheckoutUrl,
  toFriendlyErrorMessage,
} from '../lib/flowguard-domain';
import { formatCountdown, formatVnd } from '../lib/format';
import type { PublicCheckoutDetails } from '../types';

export function PublicCheckoutPage() {
  const { token } = useParams<{ token: string }>();

  const [details, setDetails] = useState<PublicCheckoutDetails | null>(null);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState('');
  const [starting, setStarting] = useState(false);
  const [nowMs, setNowMs] = useState(() => Date.now());

  useEffect(() => {
    const timer = window.setInterval(() => setNowMs(Date.now()), 1000);
    return () => window.clearInterval(timer);
  }, []);

  useEffect(() => {
    if (!token) {
      setError('This checkout link is incomplete.');
      setLoading(false);
      return;
    }
    let cancelled = false;
    setLoading(true);
    setError('');
    fetchPublicCheckout(token)
      .then((res) => {
        if (!cancelled) setDetails(res);
      })
      .catch((err) => {
        if (!cancelled) {
          setError(
            toFriendlyErrorMessage(
              err,
              'We could not open this payment link. It may have expired or been removed.',
            ),
          );
        }
      })
      .finally(() => {
        if (!cancelled) setLoading(false);
      });
    return () => {
      cancelled = true;
    };
  }, [token]);

  const handleStartCheckout = async () => {
    if (!token || starting) return;
    setError('');
    setStarting(true);
    try {
      const formPayload = await startPublicCheckout(token);
      if (!isAllowedSePayCheckoutUrl(formPayload.action)) {
        setError(
          'Checkout could not start because the payment destination failed our safety check.',
        );
        setStarting(false);
        return;
      }

      const form = document.createElement('form');
      form.method = formPayload.method || 'POST';
      form.action = formPayload.action;
      form.style.display = 'none';

      for (const [key, value] of Object.entries(formPayload.fields)) {
        const input = document.createElement('input');
        input.type = 'hidden';
        input.name = key;
        input.value = String(value);
        form.appendChild(input);
      }

      document.body.appendChild(form);
      form.submit();
    } catch (err) {
      setError(
        toFriendlyErrorMessage(err, 'Could not launch SePay checkout right now. Please try again.'),
      );
      setStarting(false);
    }
  };

  const countdown = details ? formatCountdown(details.expiresAt, nowMs) : '';
  const isLocallyExpired = countdown === 'Expired';
  const effectiveStatus =
    details &&
    isLocallyExpired &&
    (details.status === 'READY' ||
      details.status === 'CREATED' ||
      details.status === 'AWAITING_CONFIRMATION')
      ? 'EXPIRED'
      : details?.status ?? null;

  const canPay =
    effectiveStatus === 'READY' || effectiveStatus === 'AWAITING_CONFIRMATION';
  const isSandbox = details?.environment === 'SANDBOX';

  return (
    <div className="flex min-h-[100svh] flex-col bg-bg text-ink">
      {/* Sandbox / Live top bar */}
      {details && (
        <div
          className={`flex items-center justify-center gap-2 border-b px-4 py-2 text-xs font-medium ${
            isSandbox
              ? 'border-warning-line bg-warning-soft text-warning'
              : 'border-line bg-surface text-muted'
          }`}
        >
          {isSandbox ? <FlaskConical size={14} /> : <Radio size={14} className="text-success" />}
          <span>
            {isSandbox
              ? 'Sandbox Test Checkout — Do not send real money.'
              : 'Live Merchant Checkout · Powered by SePay'}
          </span>
        </div>
      )}

      <header className="mx-auto flex w-full max-w-[540px] items-center justify-between px-5 pt-6 pb-2">
        <BrandLockup size="sm" animation="none" />
        <ThemeToggleButton bare />
      </header>

      <main className="mx-auto flex w-full max-w-[540px] flex-1 flex-col justify-center px-5 py-6">
        <div className="rounded-lg border border-line bg-surface p-6 sm:p-8">
          {loading ? (
            <div className="flex flex-col items-center gap-3 py-10 text-sm text-muted">
              <Loader2 size={22} className="animate-spin text-accent" />
              <span>Loading payment details…</span>
            </div>
          ) : !details ? (
            <div className="space-y-3 py-6 text-center">
              <AlertCircle size={28} className="mx-auto text-danger" />
              <h1 className="text-lg font-semibold text-ink">Payment link unavailable</h1>
              <p className="text-sm text-muted">
                {error || 'This payment link is invalid or has expired.'}
              </p>
            </div>
          ) : (
            <div className="space-y-6">
              <div className="flex flex-wrap items-start justify-between gap-3 border-b border-line pb-5">
                <div>
                  <p className="text-xs text-muted">Amount due</p>
                  <h1 className="tabular-mono mt-1 text-3xl font-semibold tracking-tight text-ink sm:text-4xl">
                    {formatVnd(details.amountVnd)}
                  </h1>
                </div>

                {effectiveStatus && (
                  <span
                    className={`rounded border px-2.5 py-1 text-xs font-semibold ${
                      getIntentStatusPresentation(effectiveStatus).tone === 'success'
                        ? 'border-success-line bg-success-soft text-success'
                        : getIntentStatusPresentation(effectiveStatus).tone === 'warning'
                          ? 'border-warning-line bg-warning-soft text-warning'
                          : getIntentStatusPresentation(effectiveStatus).tone === 'danger'
                            ? 'border-danger-line bg-danger-soft text-danger'
                            : 'border-line bg-surface-2 text-muted'
                    }`}
                  >
                    {getIntentStatusPresentation(effectiveStatus).label}
                  </span>
                )}
              </div>

              <dl className="space-y-3 text-sm">
                <div className="flex items-center justify-between gap-4">
                  <dt className="text-muted">Invoice</dt>
                  <dd className="tabular-mono font-medium text-ink">{details.invoiceNumber}</dd>
                </div>
                <div className="flex items-center justify-between gap-4">
                  <dt className="text-muted">Payment method</dt>
                  <dd className="font-medium text-ink">{getPaymentRailLabel(details.rail)}</dd>
                </div>
                {details.description && (
                  <div className="flex items-start justify-between gap-4">
                    <dt className="shrink-0 text-muted">Description</dt>
                    <dd className="text-right text-ink">{details.description}</dd>
                  </div>
                )}
                {canPay && details.expiresAt && (
                  <div className="flex items-center justify-between gap-4">
                    <dt className="flex items-center gap-1.5 text-muted">
                      <Clock3 size={14} />
                      <span>Time remaining</span>
                    </dt>
                    <dd className="tabular-mono font-semibold text-warning">{countdown}</dd>
                  </div>
                )}
              </dl>

              {error && (
                <div
                  role="alert"
                  className="flex items-start gap-2 rounded-md border border-danger-line bg-danger-soft px-3.5 py-3 text-xs text-danger"
                >
                  <AlertCircle size={15} className="mt-0.5 shrink-0" />
                  <span>{error}</span>
                </div>
              )}

              {effectiveStatus === 'CONFIRMED' ? (
                <div className="rounded-md border border-success-line bg-success-soft p-4 text-center">
                  <CheckCircle2 size={24} className="mx-auto text-success" />
                  <div className="mt-2 text-sm font-semibold text-success">
                    Payment already confirmed
                  </div>
                  <p className="mt-1 text-xs text-muted">
                    No further payment is needed for this order.
                  </p>
                </div>
              ) : effectiveStatus === 'CANCELLED' ? (
                <div className="rounded-md border border-line bg-surface-2 p-4 text-center">
                  <XCircle size={24} className="mx-auto text-muted" />
                  <div className="mt-2 text-sm font-semibold text-ink">Payment cancelled</div>
                  <p className="mt-1 text-xs text-muted">
                    This payment link was cancelled by the merchant.
                  </p>
                </div>
              ) : effectiveStatus === 'EXPIRED' ? (
                <div className="rounded-md border border-danger-line bg-danger-soft p-4 text-center">
                  <Clock3 size={24} className="mx-auto text-danger" />
                  <div className="mt-2 text-sm font-semibold text-danger">Payment link expired</div>
                  <p className="mt-1 text-xs text-muted">
                    Ask the merchant to send you a fresh checkout link.
                  </p>
                </div>
              ) : effectiveStatus === 'FAILED' ? (
                <div className="rounded-md border border-danger-line bg-danger-soft p-4 text-center">
                  <XCircle size={24} className="mx-auto text-danger" />
                  <div className="mt-2 text-sm font-semibold text-danger">
                    Payment did not complete
                  </div>
                  <p className="mt-1 text-xs text-muted">
                    This payment attempt failed. Ask the merchant for a new checkout link.
                  </p>
                </div>
              ) : (
                <div className="space-y-3 pt-1">
                  <button
                    type="button"
                    disabled={starting}
                    onClick={() => void handleStartCheckout()}
                    className="inline-flex w-full items-center justify-center gap-2 rounded-md bg-action px-4 py-3 text-sm font-semibold text-action-ink transition-colors hover:bg-action-hover disabled:opacity-60"
                  >
                    {starting ? (
                      <>
                        <Loader2 size={16} className="animate-spin" />
                        <span>Opening SePay Checkout…</span>
                      </>
                    ) : (
                      <>
                        <span>Continue to SePay Checkout</span>
                        <ArrowRight size={16} />
                      </>
                    )}
                  </button>
                  <p className="flex items-center justify-center gap-1.5 text-center text-[11px] text-muted">
                    <Lock size={12} />
                    <span>
                      You will be redirected to SePay’s official checkout page to complete payment.
                    </span>
                  </p>
                </div>
              )}
            </div>
          )}
        </div>
      </main>
    </div>
  );
}
