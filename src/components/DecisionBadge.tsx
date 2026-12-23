import { CheckCircle2, AlertTriangle, XCircle } from 'lucide-react';
import type { DecisionSignal } from '../lib/types.ts';

interface DecisionBadgeProps {
  decision: DecisionSignal;
  size?: 'sm' | 'lg';
}

export function DecisionBadge({ decision, size = 'sm' }: DecisionBadgeProps) {
  const styles: Record<
    DecisionSignal,
    { bg: string; text: string; border: string; icon: typeof CheckCircle2; label: string }
  > = {
    BUY: {
      bg: 'bg-[#ECFDF5]',
      text: 'text-[#059669]',
      border: 'border-[#A7F3D0]',
      icon: CheckCircle2,
      label: 'BUY',
    },
    RENEGOTIATE: {
      bg: 'bg-[#FFFBEB]',
      text: 'text-[#D97706]',
      border: 'border-[#FDE68A]',
      icon: AlertTriangle,
      label: 'RENEGOTIATE',
    },
    SKIP: {
      bg: 'bg-[#FEF2F2]',
      text: 'text-[#DC2626]',
      border: 'border-[#FECACA]',
      icon: XCircle,
      label: 'SKIP',
    },
  };

  const config = styles[decision];
  const Icon = config.icon;

  if (size === 'lg') {
    return (
      <span
        className={`inline-flex items-center gap-2 rounded-full border px-4 py-2 text-base font-extrabold tracking-wide ${config.bg} ${config.text} ${config.border}`}
      >
        <Icon className="h-5 w-5" />
        {config.label}
      </span>
    );
  }

  return (
    <span
      className={`inline-flex items-center gap-1 rounded-full border px-2.5 py-0.5 text-[11px] font-bold tracking-wide ${config.bg} ${config.text} ${config.border}`}
    >
      <Icon className="h-3 w-3" />
      {config.label}
    </span>
  );
}
