import { CheckCircle2, AlertTriangle, XCircle } from 'lucide-react';
import type { DecisionSignal } from '../lib/types.ts';

interface DecisionBadgeProps {
  decision: DecisionSignal;
  size?: 'sm' | 'lg';
}

export function DecisionBadge({ decision, size = 'sm' }: DecisionBadgeProps) {
  const styles: Record<DecisionSignal, { bg: string; text: string; border: string; icon: typeof CheckCircle2; label: string }> = {
    BUY: {
      bg: 'bg-[#E7F6EF]',
      text: 'text-[#0F7A52]',
      border: 'border-[#B6E2CC]',
      icon: CheckCircle2,
      label: 'BUY',
    },
    RENEGOTIATE: {
      bg: 'bg-[#FEF3DC]',
      text: 'text-[#B45309]',
      border: 'border-[#F2D194]',
      icon: AlertTriangle,
      label: 'RENEGOTIATE',
    },
    SKIP: {
      bg: 'bg-[#FDEAEA]',
      text: 'text-[#B91C1C]',
      border: 'border-[#F1B7B7]',
      icon: XCircle,
      label: 'SKIP',
    },
  };

  const config = styles[decision];
  const Icon = config.icon;

  if (size === 'lg') {
    return (
      <span
        className={`inline-flex items-center gap-2 rounded-xl border px-4 py-2 text-base font-extrabold tracking-wide ${config.bg} ${config.text} ${config.border}`}
      >
        <Icon className="h-5 w-5" />
        {config.label}
      </span>
    );
  }

  return (
    <span
      className={`inline-flex items-center gap-1 rounded-md border px-2 py-0.5 text-[11px] font-bold tracking-wide ${config.bg} ${config.text} ${config.border}`}
    >
      <Icon className="h-3 w-3" />
      {config.label}
    </span>
  );
}
