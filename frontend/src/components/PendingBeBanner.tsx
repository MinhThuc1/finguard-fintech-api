import { Clock } from 'lucide-react';

interface PendingBeBannerProps {
  title?: string;
  description: string;
}

export function PendingBeBanner({
  title = 'Coming Soon',
  description,
}: PendingBeBannerProps) {
  return (
    <div
      role="status"
      className="flex items-start gap-3 rounded-xl border border-accent-line bg-accent-soft px-4 py-3 text-xs leading-relaxed text-ink"
    >
      <Clock size={16} className="mt-0.5 shrink-0 text-accent" aria-hidden="true" />
      <div className="min-w-0 flex-1">
        <div className="font-semibold text-ink">{title}</div>
        <p className="mt-0.5 mb-0 text-muted">{description}</p>
      </div>
    </div>
  );
}
