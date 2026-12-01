import {
  Activity,
  ArrowDownLeft,
  ArrowUpRight,
  PlusCircle,
  QrCode,
  ReceiptText,
  Search,
  X,
} from 'lucide-react';
import { motion } from 'motion/react';
import { useCallback, useEffect, useState } from 'react';
import { Link, useSearchParams } from 'react-router-dom';
import { FG_SPRING, MotionItem, MotionPage } from '../components/MotionPrimitives';
import { fetchPayments, fetchWalletTransactions } from '../lib/finguard-api';
import { formatVnd } from '../lib/format';
import { useAuthStore } from '../store/auth.store';
import { useUiStore } from '../store/ui.store';
import type { PaginationMeta, PaymentOrder, WalletTransactionItem } from '../types';

type ActivityTab = 'ledger' | 'payments';

const LEDGER_FILTERS = [
  { id: 'ALL', label: 'All' },
  { id: 'TOP_UP', label: 'Top-Up' },
  { id: 'TRANSFER_IN', label: 'Received' },
  { id: 'TRANSFER_OUT', label: 'Sent' },
  { id: 'REFUND', label: 'Refund' },
  { id: 'ADJUSTMENT', label: 'Adjustment' },
] as const;

const PAYMENT_FILTERS = [
  { id: 'ALL', label: 'All' },
  { id: 'PENDING', label: 'Pending' },
  { id: 'PAID', label: 'Paid' },
  { id: 'EXPIRED', label: 'Expired' },
  { id: 'CANCELLED', label: 'Cancelled' },
  { id: 'FAILED', label: 'Failed' },
] as const;

export function ActivityPage() {
  const isStubSession = useAuthStore((s) => s.isStubSession);
  const hideBalance = useUiStore((s) => s.hideBalance);
  const [searchParams, setSearchParams] = useSearchParams();

  const initialTab: ActivityTab =
    searchParams.get('tab') === 'payments' ? 'payments' : 'ledger';

  const [tab, setTab] = useState<ActivityTab>(initialTab);
  const [ledgerFilter, setLedgerFilter] = useState<string>('ALL');
  const [paymentFilter, setPaymentFilter] = useState<string>('ALL');
  const [searchQuery, setSearchQuery] = useState('');
  const [page, setPage] = useState(1);

  const [loading, setLoading] = useState(false);
  const [ledgerItems, setLedgerItems] = useState<WalletTransactionItem[]>([]);
  const [paymentItems, setPaymentItems] = useState<PaymentOrder[]>([]);
  const [pagination, setPagination] = useState<PaginationMeta | null>(null);

  const loadData = useCallback(async () => {
    if (isStubSession) return;
    setLoading(true);
    try {
      if (tab === 'ledger') {
        const res = await fetchWalletTransactions({
          page,
          limit: 15,
          ...(ledgerFilter !== 'ALL' ? { type: ledgerFilter } : {}),
          ...(searchQuery.trim() ? { search: searchQuery.trim() } : {}),
        });
        setLedgerItems(res.items);
        setPagination(res.pagination);
      } else {
        const res = await fetchPayments({
          page,
          limit: 15,
          ...(paymentFilter !== 'ALL' ? { status: paymentFilter } : {}),
        });
        setPaymentItems(res.items);
        setPagination(res.pagination);
      }
    } catch {
      // Keep current list on error
    } finally {
      setLoading(false);
    }
  }, [isStubSession, ledgerFilter, page, paymentFilter, searchQuery, tab]);

  useEffect(() => {
    void loadData();
  }, [loadData]);

  const handleTabChange = (nextTab: ActivityTab) => {
    setTab(nextTab);
    setPage(1);
    const nextParams = new URLSearchParams(searchParams);
    nextParams.set('tab', nextTab);
    setSearchParams(nextParams, { replace: true });
  };

  const activeFilters = tab === 'ledger' ? LEDGER_FILTERS : PAYMENT_FILTERS;
  const activeFilterValue = tab === 'ledger' ? ledgerFilter : paymentFilter;
  const setActiveFilterValue = (val: string) => {
    setPage(1);
    if (tab === 'ledger') setLedgerFilter(val);
    else setPaymentFilter(val);
  };

  const hasCustomFilter = activeFilterValue !== 'ALL' || Boolean(searchQuery.trim());

  return (
    <MotionPage className="mx-auto w-full max-w-[960px] px-4 py-6 md:px-7 md:py-8">
      <MotionItem>
        <header className="mb-5 flex flex-col gap-4 sm:flex-row sm:items-center sm:justify-between">
          <div>
            <h1 className="m-0 text-2xl font-semibold tracking-[-0.025em] text-ink">Activity</h1>
            <p className="mt-1 mb-0 text-[13px] text-muted">
              Track your wallet ledger and SePay top-up order history.
            </p>
          </div>

          <div
            role="tablist"
            aria-label="Activity view"
            className="grid grid-cols-2 gap-1 rounded-xl border border-line bg-surface-2 p-1 sm:w-[300px]"
          >
            {(
              [
                { id: 'ledger' as const, label: 'Wallet Ledger' },
                { id: 'payments' as const, label: 'Top-Up Orders' },
              ] as const
            ).map(({ id, label }) => {
              const selected = tab === id;
              return (
                <button
                  key={id}
                  type="button"
                  role="tab"
                  aria-selected={selected}
                  onClick={() => handleTabChange(id)}
                  className={`relative min-h-10 rounded-lg px-3 text-xs font-semibold whitespace-nowrap transition-colors ${
                    selected ? 'text-ink' : 'text-muted hover:text-ink'
                  }`}
                >
                  {selected && (
                    <motion.span
                      layoutId="activity-tab-pill"
                      transition={FG_SPRING}
                      className="absolute inset-0 rounded-lg border border-line-strong bg-surface shadow-sm"
                    />
                  )}
                  <span className="relative z-10">{label}</span>
                </button>
              );
            })}
          </div>
        </header>
      </MotionItem>

      <MotionItem>
        <section className="fg-card mb-5 flex flex-col gap-3 p-4 sm:p-5">
          {tab === 'ledger' && (
            <div className="relative flex items-center">
              <Search
                size={15}
                className="pointer-events-none absolute left-3.5 text-muted"
                aria-hidden="true"
              />
              <input
                type="search"
                aria-label="Search transactions"
                placeholder="Search by note or reference ID"
                value={searchQuery}
                onChange={(e) => {
                  setPage(1);
                  setSearchQuery(e.target.value);
                }}
                className="w-full rounded-xl border border-line bg-bg py-2.5 pr-9 pl-10 text-sm text-ink placeholder:text-muted-subtle focus:border-accent focus:outline-none"
              />
              {searchQuery && (
                <button
                  type="button"
                  onClick={() => {
                    setPage(1);
                    setSearchQuery('');
                  }}
                  aria-label="Clear search"
                  className="absolute right-2.5 inline-grid h-7 w-7 place-items-center rounded-lg text-muted hover:bg-surface-2 hover:text-ink"
                >
                  <X size={14} />
                </button>
              )}
            </div>
          )}

          <div className="flex flex-wrap items-center gap-1.5" role="group" aria-label="Filter items">
            {activeFilters.map(({ id, label }) => {
              const active = activeFilterValue === id;
              return (
                <button
                  key={id}
                  type="button"
                  onClick={() => setActiveFilterValue(id)}
                  className={`min-h-8 rounded-full border px-3 text-xs font-medium whitespace-nowrap transition-colors ${
                    active
                      ? 'border-accent-line bg-accent-soft text-accent'
                      : 'border-line bg-surface-2 text-muted hover:border-line-strong hover:text-ink'
                  }`}
                >
                  {label}
                </button>
              );
            })}
          </div>
        </section>
      </MotionItem>

      <MotionItem>
        <section className="fg-card p-5 sm:p-6">
          {loading ? (
            <div className="py-10 text-center text-xs text-muted">Loading activity...</div>
          ) : tab === 'ledger' ? (
            ledgerItems.length === 0 ? (
              <div className="flex flex-col items-center gap-4 py-8 text-center">
                <Activity size={28} className="text-muted" aria-hidden="true" />
                <div className="max-w-[42ch]">
                  <h2 className="m-0 text-base font-semibold text-ink">
                    {hasCustomFilter ? 'No matching transactions' : 'No wallet transactions yet'}
                  </h2>
                  <p className="mt-1.5 mb-0 text-xs leading-relaxed text-muted">
                    {hasCustomFilter
                      ? 'Try clearing your search or selecting All filters.'
                      : 'When you top up via SePay or send/receive transfers, every ledger entry appears here.'}
                  </p>
                </div>
                <div className="flex flex-wrap justify-center gap-2.5">
                  <Link
                    to="/top-up"
                    className="inline-flex min-h-10 items-center gap-1.5 rounded-xl bg-action px-4 text-xs font-semibold text-action-ink"
                  >
                    <PlusCircle size={14} />
                    <span>Top Up</span>
                  </Link>
                  <Link
                    to="/qr/receive"
                    className="inline-flex min-h-10 items-center gap-1.5 rounded-xl border border-line bg-surface-2 px-4 text-xs font-semibold text-ink"
                  >
                    <QrCode size={14} />
                    <span>Share My QR</span>
                  </Link>
                </div>
              </div>
            ) : (
              <ul className="m-0 flex list-none flex-col divide-y divide-line p-0">
                {ledgerItems.map((tx) => {
                  const isCredit = tx.direction === 'CREDIT';
                  const title = tx.counterparty
                    ? `${isCredit ? 'From' : 'To'} ${tx.counterparty.fullName}`
                    : tx.type === 'TOP_UP'
                      ? 'SePay Top-Up'
                      : tx.type.replace('_', ' ');
                  return (
                    <li
                      key={tx.id}
                      className="flex flex-wrap items-center justify-between gap-3 py-3.5 first:pt-0 last:pb-0"
                    >
                      <div className="flex min-w-0 items-center gap-3">
                        <span
                          className={`inline-grid h-10 w-10 shrink-0 place-items-center rounded-xl border ${
                            isCredit
                              ? 'border-success-line bg-success-soft text-success'
                              : 'border-line bg-surface-2 text-ink'
                          }`}
                        >
                          {isCredit ? <ArrowDownLeft size={17} /> : <ArrowUpRight size={17} />}
                        </span>
                        <div className="min-w-0">
                          <div className="truncate text-sm font-semibold text-ink">{title}</div>
                          <div className="truncate text-xs text-muted">
                            {tx.description || tx.referenceType} ·{' '}
                            {new Date(tx.createdAt).toLocaleString()}
                          </div>
                        </div>
                      </div>
                      <div className="text-right">
                        <div
                          className={`tabular-mono text-sm font-semibold ${
                            isCredit ? 'text-success' : 'text-ink'
                          }`}
                        >
                          {hideBalance
                            ? '••••'
                            : `${isCredit ? '+' : '-'}${formatVnd(tx.amount)}`}
                        </div>
                        <div className="tabular-mono text-[11px] text-muted-subtle">
                          After: {hideBalance ? '••••' : formatVnd(tx.balanceAfter)}
                        </div>
                      </div>
                    </li>
                  );
                })}
              </ul>
            )
          ) : paymentItems.length === 0 ? (
            <div className="flex flex-col items-center gap-4 py-8 text-center">
              <ReceiptText size={28} className="text-muted" aria-hidden="true" />
              <div className="max-w-[42ch]">
                <h2 className="m-0 text-base font-semibold text-ink">
                  {hasCustomFilter ? 'No matching top-up orders' : 'No top-up orders yet'}
                </h2>
                <p className="mt-1.5 mb-0 text-xs leading-relaxed text-muted">
                  SePay VietQR orders you initiate will appear here with their live status.
                </p>
              </div>
              <Link
                to="/top-up"
                className="inline-flex min-h-10 items-center gap-1.5 rounded-xl bg-action px-4 text-xs font-semibold text-action-ink"
              >
                <PlusCircle size={14} />
                <span>Create Top-Up Order</span>
              </Link>
            </div>
          ) : (
            <ul className="m-0 flex list-none flex-col divide-y divide-line p-0">
              {paymentItems.map((order) => (
                <li
                  key={order.id}
                  className="flex flex-wrap items-center justify-between gap-3 py-3.5 first:pt-0 last:pb-0"
                >
                  <div>
                    <div className="tabular-mono text-sm font-semibold text-ink">
                      {order.orderCode}
                    </div>
                    <div className="text-xs text-muted">
                      {order.bankName} · {new Date(order.createdAt).toLocaleString()}
                    </div>
                  </div>
                  <div className="flex items-center gap-3">
                    <span
                      className={`tabular-mono rounded-full border px-2.5 py-0.5 text-[10px] font-semibold uppercase ${
                        order.status === 'PAID'
                          ? 'border-success-line bg-success-soft text-success'
                          : order.status === 'PENDING' || order.status === 'CREATED'
                            ? 'border-accent-line bg-accent-soft text-accent'
                            : 'border-danger-line bg-danger-soft text-danger'
                      }`}
                    >
                      {order.status}
                    </span>
                    <span className="tabular-mono text-sm font-semibold text-ink">
                      {hideBalance ? '••••' : formatVnd(order.amount)}
                    </span>
                  </div>
                </li>
              ))}
            </ul>
          )}

          {pagination && pagination.totalPages > 1 && (
            <div className="mt-5 flex items-center justify-between border-t border-line pt-4 text-xs">
              <span className="tabular-mono text-muted">
                Page {pagination.page} of {pagination.totalPages} ({pagination.total} total)
              </span>
              <div className="flex gap-2">
                <button
                  type="button"
                  disabled={page <= 1}
                  onClick={() => setPage((p) => Math.max(1, p - 1))}
                  className="min-h-8 rounded-lg border border-line bg-surface-2 px-3 font-semibold text-ink disabled:opacity-40"
                >
                  Previous
                </button>
                <button
                  type="button"
                  disabled={!pagination.hasNext}
                  onClick={() => setPage((p) => p + 1)}
                  className="min-h-8 rounded-lg border border-line bg-surface-2 px-3 font-semibold text-ink disabled:opacity-40"
                >
                  Next
                </button>
              </div>
            </div>
          )}
        </section>
      </MotionItem>
    </MotionPage>
  );
}
