import { ArrowLeft, QrCode, ScanLine } from 'lucide-react';
import { motion } from 'motion/react';
import { Link } from 'react-router-dom';
import { FG_SPRING } from './MotionPrimitives';

interface QrHubHeaderProps {
  active: 'scan' | 'receive';
}

export function QrHubHeader({ active }: QrHubHeaderProps) {
  const tabs = [
    { id: 'scan' as const, to: '/qr/scan', label: 'Scan QR', icon: ScanLine },
    { id: 'receive' as const, to: '/qr/receive', label: 'My Receive QR', icon: QrCode },
  ];

  return (
    <header className="mb-5 flex flex-col gap-3.5">
      <div className="flex items-center justify-between gap-3">
        <motion.div whileHover={{ x: -2 }} whileTap={{ scale: 0.96 }} transition={FG_SPRING}>
          <Link
            to="/"
            className="inline-flex min-h-11 items-center gap-1.5 rounded-xl border border-line bg-surface-2 px-3 text-xs font-semibold whitespace-nowrap text-ink transition-colors hover:border-line-strong hover:bg-surface-3 sm:min-h-9"
          >
            <ArrowLeft size={14} />
            <span>Home</span>
          </Link>
        </motion.div>

        <span className="tabular-mono rounded-full border border-line bg-surface-2 px-2.5 py-1 text-[10px] font-medium tracking-wide text-muted uppercase">
          QR Hub
        </span>
      </div>

      {/* MoMo-style 1-Tap QR Hub Switcher (ADR-013 & ADR-014) */}
      <nav
        aria-label="QR mode switcher"
        className="grid grid-cols-2 gap-1 rounded-xl border border-line bg-surface-2 p-1"
      >
        {tabs.map(({ id, to, label, icon: Icon }) => {
          const isCurrent = active === id;
          return (
            <Link
              key={id}
              to={to}
              aria-current={isCurrent ? 'page' : undefined}
              className={`relative inline-flex min-h-11 items-center justify-center gap-2 rounded-lg px-3 text-xs font-semibold whitespace-nowrap transition-colors sm:min-h-9.5 sm:text-sm ${
                isCurrent ? 'text-ink' : 'text-muted hover:text-ink'
              }`}
            >
              {isCurrent && (
                <motion.span
                  layoutId="qr-hub-pill"
                  transition={FG_SPRING}
                  className="pointer-events-none absolute inset-0 rounded-lg border border-line bg-surface shadow-xs"
                />
              )}
              <Icon size={15} className={`relative z-10 ${isCurrent ? 'text-accent' : ''}`} />
              <span className="relative z-10">{label}</span>
            </Link>
          );
        })}
      </nav>
    </header>
  );
}
