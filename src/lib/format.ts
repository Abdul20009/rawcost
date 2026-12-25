import type { PortName } from './types.ts';

export function formatNgn(value: number, decimals = 2): string {
  if (!Number.isFinite(value)) return '—';
  const sign = value < 0 ? '-' : '';
  const abs = Math.abs(value);
  return `${sign}₦${abs.toLocaleString('en-NG', {
    minimumFractionDigits: decimals,
    maximumFractionDigits: decimals,
  })}`;
}

export const PORT_LABELS: Record<PortName, string> = {
  APAPA: 'Apapa Port',
  TINCAN: 'Tin Can Island',
  LEKKI: 'Lekki Deep Sea',
  MMIA_AIR: 'Air Freight (MMIA / Lagos Airport)',
};
