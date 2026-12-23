import type {
  DocumentType,
  PortName,
  ShipmentMode,
  TariffCategory,
} from './types.ts';

export function formatNgn(value: number, decimals = 0): string {
  if (!Number.isFinite(value)) return '₦0';
  const sign = value < 0 ? '-' : '';
  const abs = Math.abs(value);
  return `${sign}₦${abs.toLocaleString('en-NG', {
    minimumFractionDigits: decimals,
    maximumFractionDigits: decimals,
  })}`;
}

export function formatNgnCompact(value: number): string {
  if (!Number.isFinite(value)) return '₦0';
  const sign = value < 0 ? '-' : '';
  const abs = Math.abs(value);
  if (abs >= 1_000_000_000) return `${sign}₦${(abs / 1_000_000_000).toFixed(2)}B`;
  if (abs >= 1_000_000) return `${sign}₦${(abs / 1_000_000).toFixed(2)}M`;
  if (abs >= 1_000) return `${sign}₦${(abs / 1_000).toFixed(0)}K`;
  return `${sign}₦${abs.toFixed(0)}`;
}

export function formatUsd(value: number, decimals = 2): string {
  if (!Number.isFinite(value)) return '$0.00';
  const sign = value < 0 ? '-' : '';
  const abs = Math.abs(value);
  return `${sign}$${abs.toLocaleString('en-US', {
    minimumFractionDigits: decimals,
    maximumFractionDigits: decimals,
  })}`;
}

export function formatFx(value: number, decimals = 2): string {
  if (!Number.isFinite(value)) return '₦0/$';
  return `₦${value.toLocaleString('en-NG', {
    minimumFractionDigits: decimals,
    maximumFractionDigits: decimals,
  })}/$`;
}

export function formatPct(value: number, decimals = 1): string {
  if (!Number.isFinite(value)) return '0.0%';
  return `${value.toFixed(decimals)}%`;
}

export function formatDateShort(dateStr: string | null | undefined): string {
  if (!dateStr) return '—';
  const datePart = dateStr.slice(0, 10);
  const parsed = new Date(`${datePart}T00:00:00Z`);
  if (Number.isNaN(parsed.getTime())) return dateStr;
  return parsed.toLocaleDateString('en-GB', {
    day: 'numeric',
    month: 'short',
    year: 'numeric',
    timeZone: 'UTC',
  });
}

export function daysSinceDate(dateStr: string | null | undefined): number {
  if (!dateStr) return 0;
  const datePart = dateStr.slice(0, 10);
  const arrival = new Date(`${datePart}T00:00:00Z`);
  if (Number.isNaN(arrival.getTime())) return 0;
  const now = new Date();
  const todayUtc = Date.UTC(now.getUTCFullYear(), now.getUTCMonth(), now.getUTCDate());
  const diffMs = todayUtc - arrival.getTime();
  return Math.max(0, Math.floor(diffMs / 86_400_000));
}

export const PORT_LABELS: Record<PortName, string> = {
  APAPA: 'Apapa Port',
  TINCAN: 'Tin Can Island',
  LEKKI: 'Lekki Deep Sea',
  MMIA_AIR: 'Air Freight (MMIA / Lagos Airport)',
};

export const MODE_LABELS: Record<ShipmentMode, string> = {
  FCL_20FT: '20ft Full Container',
  FCL_40FT: '40ft Full Container',
  LCL: 'Shared Container (LCL)',
  AIR_CARGO: 'Air Cargo (MMIA)',
};

export const CATEGORY_LABELS: Record<TariffCategory, string> = {
  MOBILE_DEVICES: 'Phones & Tablets',
  PHONE_ACCESSORIES: 'Phone Accessories',
  COMPUTER_PARTS: 'Computer Parts',
  SOLAR: 'Solar Equipment',
};

export const DOC_TYPE_LABELS: Record<DocumentType, string> = {
  INVOICE: 'Commercial Invoice',
  PACKING_LIST: 'Packing List',
  BOL: 'Bill of Lading',
  FORM_M: 'Form M',
  PAAR: 'Customs Assessment (PAAR)',
  PERMIT: 'Product Permits (SONCAP / NAFDAC)',
};

/**
 * PDF-safe Naira formatting because built-in Helvetica in jsPDF does not include the ₦ glyph.
 */
export function formatNgnPdf(value: number, decimals = 0): string {
  if (!Number.isFinite(value)) return 'NGN 0';
  const sign = value < 0 ? '-' : '';
  const abs = Math.abs(value);
  return `${sign}NGN ${abs.toLocaleString('en-US', {
    minimumFractionDigits: decimals,
    maximumFractionDigits: decimals,
  })}`;
}

export function formatFxPdf(value: number, decimals = 2): string {
  if (!Number.isFinite(value)) return 'NGN 0/USD';
  return `NGN ${value.toLocaleString('en-US', {
    minimumFractionDigits: decimals,
    maximumFractionDigits: decimals,
  })}/USD`;
}
