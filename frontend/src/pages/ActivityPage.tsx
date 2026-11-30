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
import { useState } from 'react';
import { Link, useSearchParams } from 'react-router-dom';
import { FG_SPRING, MotionItem, MotionPage } from '../components/MotionPrimitives';
import { PendingBeBanner } from '../components/PendingBeBanner';
import { useUiStore } from '../store/ui.store';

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
  const hideBalance = useUiStore((s) => s.hideBalance);
  const [searchParams, setSearchParams] = useSearchParams();

  const initialTab: ActivityTab =
    searchParams.get('tab') === 'payments' ? 'payments' : 'ledger';

  const [tab, setTab] = useState<ActivityTab>(initialTab);
  const [ledgerFilter, setLedgerFilter] = useState<string>('ALL');
  const [paymentFilter, setPaymentFilter] = useState<string>('ALL');
  const [searchQuery, setSearchQuery] = useState('');

  const handleTabChange = (nextTab: ActivityTab) => {
    setTab(nextTab);
    const nextParams = new URLSearchParams(searchParams);
    nextParams.set('tab', nextTab);
    setSearchParams(nextParams, { replace: true });
  };

  const activeFilters = tab === 'ledger' ? LEDGER_FILTERS : PAYMENT_FILTERS;
  const activeFilterValue = tab === 'ledger' ? ledgerFilter : paymentFilter;
  const setActiveFilterValue = tab === 'ledger' ? setLedgerFilter : setPaymentFilter;

  const hasCustomFilter = activeFilterValue !== 'ALL' || Boolean(searchQuery.trim());

  return (
    <MotionPage className="mx-auto w-full max-w-[960px] px-4 py-6 md:px-7 md:py-8">
      {/* Header & Primary Segmented Tabs */}
      <MotionItem>
        <header className="mb-5 flex flex-col gap-4 sm:flex-row sm:items-center sm:justify-between">
          <div>
            <h1 className="m-0 text-2xl font-semibold tracking-[-0.025em] text-ink">Activity</h1>
            <p className="mt-1 mb-0 text-[13px] text-muted">
              Track your wallet activity and top-up history.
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
                      className="pointer-events-none absolute inset-0 rounded-lg border border-line bg-surface shadow-xs"
                    />
                  )}
                  <span className="relative z-10">{label}</span>
                </button>
              );
            })}
          </div>
        </header>
      </MotionItem>

      <div className="flex flex-col gap-4">
        {/* MoMo-Style Period Cashflow Summary Bar (ADR-014) */}
        <MotionItem>
          <section
            aria-label="Period cashflow summary"
            className="fg-card grid grid-cols-3 divide-x divide-line overflow-hidden"
          >
            <div className="px-3.5 py-3.5 sm:px-5">
              <div className="flex items-center gap-1.5 text-[11px] font-medium text-muted">
                <ArrowDownLeft size={13} className="text-success" />
                <span>Money In</span>
              </div>
              <div className="tabular-mono mt-1 text-sm font-semibold text-success sm:text-base">
                {hideBalance ? '••••••' : '+0 VND'}
              </div>
            </div>
            <div className="px-3.5 py-3.5 sm:px-5">
              <div className="flex items-center gap-1.5 text-[11px] font-medium text-muted">
                <ArrowUpRight size={13} className="text-muted" />
                <span>Money Out</span>
              </div>
              <div className="tabular-mono mt-1 text-sm font-semibold text-ink sm:text-base">
                {hideBalance ? '••••••' : '-0 VND'}
              </div>
            </div>
            <div className="px-3.5 py-3.5 sm:px-5">
              <div className="text-[11px] font-medium text-muted">Net Flow</div>
              <div className="tabular-mono mt-1 text-sm font-semibold text-ink sm:text-base">
                {hideBalance ? '••••••' : '0 VND'}
              </div>
            </div>
          </section>
        </MotionItem>

        {/* Search & Horizontal Filter Pills */}
        <MotionItem>
          <section className="fg-card flex flex-col gap-3.5 p-4 sm:p-5">
            <div className="flex flex-wrap items-center gap-2.5">
              <div className="relative min-w-[200px] flex-1">
                <Search
                  size={15}
                  className="pointer-events-none absolute top-1/2 left-3.5 -translate-y-1/2 text-muted"
                />
                <input
                  type="search"
                  placeholder={
                    tab === 'ledger'
                      ? 'Search by reference ID or memo…'
                      : 'Search by SePay order code…'
                  }
                  value={searchQuery}
                  onChange={(e) => setSearchQuery(e.target.value.slice(0, 100))}
                  className="min-h-10.5 w-full rounded-xl border border-line-strong bg-[var(--input-bg)] pr-9 pl-9.5 text-xs text-ink outline-none focus:border-accent focus:ring-3 focus:ring-accent-soft sm:text-sm"
                />
                {searchQuery && (
                  <button
                    type="button"
                    aria-label="Clear search"
                    onClick={() => setSearchQuery('')}
                    className="absolute top-1/2 right-2 inline-grid h-7 w-7 -translate-y-1/2 place-items-center rounded-lg text-muted hover:text-ink"
                  >
                    <X size={14} />
                  </button>
                )}
              </div>

              {hasCustomFilter && (
                <button
                  type="button"
                  onClick={() => {
                    setActiveFilterValue('ALL');
                    setSearchQuery('');
                  }}
                  className="inline-flex min-h-10.5 items-center rounded-xl border border-line bg-surface-2 px-3 text-xs font-semibold text-muted transition hover:text-ink"
                >
                  Clear Filters
                </button>
              )}
            </div>

            <div className="flex flex-wrap gap-1.5" role="group" aria-label="Status and type filters">
              {activeFilters.map(({ id, label }) => {
                const active = activeFilterValue === id;
                return (
                  <button
                    key={id}
                    type="button"
                    onClick={() => setActiveFilterValue(id)}
                    className={`min-h-8.5 rounded-full border px-3 text-xs font-semibold transition-colors ${
                      active
                        ? 'border-accent bg-accent-soft text-accent'
                        : 'border-line bg-surface-2 text-muted hover:text-ink'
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
          <PendingBeBanner
            description={
              tab === 'ledger'
                ? 'Full transaction history is coming soon. Your completed transfers and top-ups will appear here automatically.'
                : 'Top-up order tracking is coming soon. Your pending and completed bank transfers will appear here automatically.'
            }
          />
        </MotionItem>

        {/* Empty State */}
        <MotionItem>
          <section className="fg-card flex flex-col items-center gap-3.5 px-6 py-12 text-center">
            {tab === 'ledger' ? (
              <Activity size={24} className="text-muted" aria-hidden="true" />
            ) : (
              <ReceiptText size={24} className="text-muted" aria-hidden="true" />
            )}
            <div className="max-w-[40ch]">
              <h2 className="m-0 text-sm font-semibold text-ink">
                {tab === 'ledger' ? 'No ledger entries yet' : 'No top-up orders yet'}
              </h2>
              <p className="mt-1.5 mb-0 text-xs leading-relaxed text-muted">
                {tab === 'ledger'
                  ? 'Every completed top-up, P2P transfer, refund, and adjustment creates an immutable ledger record with exact Balance Before and Balance After.'
                  : 'Create a SePay VietQR top-up order to track live bank settlement and resume unpaid orders anytime.'}
              </p>
            </div>
            <div className="mt-1 flex flex-wrap justify-center gap-2">
              <Link
                to="/top-up"
                className="inline-flex min-h-10 items-center gap-1.5 rounded-xl bg-action px-4 text-xs font-semibold text-action-ink transition-colors hover:bg-action-hover"
              >
                <PlusCircle size={14} />
                <span>Top Up Wallet</span>
              </Link>
              <Link
                to="/qr/receive"
                className="inline-flex min-h-10 items-center gap-1.5 rounded-xl border border-line bg-surface-2 px-4 text-xs font-semibold text-ink transition-colors hover:border-line-strong hover:bg-surface-3"
              >
                <QrCode size={14} />
                <span>My Receive QR</span>
              </Link>
            </div>
          </section>
        </MotionItem>
      </div>
    </MotionPage>
  );
}
