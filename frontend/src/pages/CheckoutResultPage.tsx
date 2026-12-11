import {
  AlertCircle,
  CheckCircle2,
  Clock3,
  FlaskConical,
  Loader2,
  RefreshCw,
  XCircle,
} from 'lucide-react';
import { useCallback, useEffect, useRef, useState } from 'react';
import { Link, useSearchParams } from 'react-router-dom';
import { ThemeToggleButton } from '../components/AppShell';
import { BrandLockup } from '../components/BrandMark';
import { fetchPublicCheckoutStatus } from '../lib/flowguard-api';
import {
  getPaymentRailLabel,
  resolveCheckoutResultViewState,
  toFriendlyErrorMessage,
} from '../lib/flowguard-domain';
import { formatVnd } from '../lib/format';
import type { PublicCheckoutDetails } from '../types';

const MAX_POLL_ATTEMPTS = 40;
const POLL_INTERVAL_MS = 3000;

export function CheckoutResultPage() {
  const [searchParams] = useSearchParams();
  const token = searchParams.get('token')?.trim() ?? '';
  const outcome = searchParams.get('outcome');

  const [details, setDetails] = useState<PublicCheckoutDetails | null>(null);
  const [loading, setLoading] = useState(Boolean(token));
  const [checking, setChecking] = useState(false);
  const [error, setError] = useState('');
  const [timedOut, setTimedOut] = useState(false);
  const [notFound, setNotFound] = useState(false);
  const pollCountRef = useRef(0);

  const checkOnce = useCallback(async () => {
    if (!token) return { details: null as PublicCheckoutDetails | null, fatalNotFound: false };
    setChecking(true);
    setError('');
    try {
      const latest = await fetchPublicCheckoutStatus(token);
      setDetails(latest);
      setNotFound(false);
      return { details: latest, fatalNotFound: false };
    } catch (err) {
      const status = (err as { response?: { status?: number } })?.response?.status;
      if (status === 404) {
        setNotFound(true);
        setError('This checkout link could not be found. Ask the merchant for a valid link.');
        return { details: null as PublicCheckoutDetails | null, fatalNotFound: true };
      }
      setError(
        toFriendlyErrorMessage(err, 'Could not verify payment status right now. Try again shortly.'),
      );
      return { details: null as PublicCheckoutDetails | null, fatalNotFound: false };
    } finally {
      setLoading(false);
      setChecking(false);
    }
  }, [token]);

  useEffect(() => {
    if (!token) {
      setLoading(false);
      return;
    }

    let cancelled = false;
    let timerId: number | null = null;
    pollCountRef.current = 0;
    setTimedOut(false);
    setNotFound(false);

    const runPoll = async () => {
      const { details: latest, fatalNotFound } = await checkOnce();
      if (cancelled || fatalNotFound) return;

      const isTerminal =
        latest?.status === 'CONFIRMED' ||
        latest?.status === 'CANCELLED' ||
        latest?.status === 'EXPIRED' ||
        latest?.status === 'FAILED';

      if (isTerminal) return;

      pollCountRef.current += 1;
      if (pollCountRef.current >= MAX_POLL_ATTEMPTS) {
        setTimedOut(true);
        return;
      }

      timerId = window.setTimeout(() => {
        void runPoll();
      }, POLL_INTERVAL_MS);
    };

    void runPoll();

    return () => {
      cancelled = true;
      if (timerId !== null) window.clearTimeout(timerId);
    };
  }, [token, checkOnce]);

  const view = resolveCheckoutResultViewState(details?.status ?? null, outcome, timedOut);
  const isSandbox = details?.environment === 'SANDBOX';

  return (
    <div className="flex min-h-[100svh] flex-col bg-bg text-ink">
      {isSandbox && (
        <div className="flex items-center justify-center gap-2 border-b border-warning-line bg-warning-soft px-4 py-2 text-xs font-medium text-warning">
          <FlaskConical size={14} />
          <span>Sandbox Test Checkout Result — No real money was charged.</span>
        </div>
      )}

      <header className="mx-auto flex w-full max-w-[540px] items-center justify-between px-5 pt-6 pb-2">
        <BrandLockup size="sm" animation="none" />
        <ThemeToggleButton bare />
      </header>

      <main className="mx-auto flex w-full max-w-[540px] flex-1 flex-col justify-center px-5 py-6">
        <div className="rounded-lg border border-line bg-surface p-6 sm:p-8">
          {!token || notFound ? (
            <div className="space-y-3 py-6 text-center">
              <AlertCircle size={28} className="mx-auto text-danger" />
              <h1 className="text-lg font-semibold text-ink">
                {notFound ? 'Payment link not found' : 'Payment link is incomplete'}
              </h1>
              <p className="text-sm text-muted">
                {notFound
                  ? error
                  : 'We need your checkout link reference to verify payment status.'}
              </p>
            </div>
          ) : loading ? (
            <div className="flex flex-col items-center gap-3 py-10 text-sm text-muted">
              <Loader2 size={22} className="animate-spin text-accent" />
              <span>Verifying payment status with SePay…</span>
            </div>
          ) : (
            <div className="space-y-6">
              <div className="text-center">
                {view.state === 'confirmed' ? (
                  <CheckCircle2 size={34} className="mx-auto text-success" />
                ) : view.state === 'cancelled' || view.state === 'failed' ? (
                  <XCircle size={34} className="mx-auto text-danger" />
                ) : view.state === 'expired' ? (
                  <Clock3 size={34} className="mx-auto text-danger" />
                ) : (
                  <Loader2 size={30} className="mx-auto animate-spin text-warning" />
                )}

                <h1 className="mt-3 text-xl font-semibold tracking-tight text-ink">
                  {view.headline}
                </h1>
                <p className="mt-1.5 text-sm leading-relaxed text-muted">{view.detail}</p>
              </div>

              {error && (
                <div
                  role="alert"
                  className="flex items-start gap-2 rounded-md border border-danger-line bg-danger-soft px-3.5 py-2.5 text-xs text-danger"
                >
                  <AlertCircle size={14} className="mt-0.5 shrink-0" />
                  <span>{error}</span>
                </div>
              )}

              {details && (
                <dl className="space-y-3 rounded-md border border-line bg-bg p-4 text-sm">
                  <div className="flex items-center justify-between gap-4">
                    <dt className="text-muted">Amount</dt>
                    <dd className="tabular-mono font-semibold text-ink">
                      {formatVnd(details.amountVnd)}
                    </dd>
                  </div>
                  <div className="flex items-center justify-between gap-4">
                    <dt className="text-muted">Invoice</dt>
                    <dd className="tabular-mono font-medium text-ink">{details.invoiceNumber}</dd>
                  </div>
                  <div className="flex items-center justify-between gap-4">
                    <dt className="text-muted">Payment method</dt>
                    <dd className="font-medium text-ink">{getPaymentRailLabel(details.rail)}</dd>
                  </div>
                </dl>
              )}

              <div className="flex flex-wrap items-center justify-center gap-3">
                {view.state === 'waiting' && (
                  <button
                    type="button"
                    disabled={checking}
                    onClick={() => void checkOnce()}
                    className="inline-flex items-center gap-2 rounded-md border border-line-strong bg-surface-2 px-4 py-2 text-xs font-semibold text-ink hover:bg-surface-3 disabled:opacity-60"
                  >
                    <RefreshCw size={14} className={checking ? 'animate-spin' : ''} />
                    <span>Check status again</span>
                  </button>
                )}

                {(details?.status === 'READY' || details?.status === 'AWAITING_CONFIRMATION') && (
                  <Link
                    to={`/checkout/${encodeURIComponent(token)}`}
                    className="inline-flex items-center gap-2 rounded-md bg-action px-4 py-2 text-xs font-semibold text-action-ink hover:bg-action-hover"
                  >
                    Return to checkout
                  </Link>
                )}
              </div>
            </div>
          )}
        </div>
      </main>
    </div>
  );
}
