import { useEffect, useRef, type ReactNode } from 'react';
import { X } from 'lucide-react';
import type Decimal from 'decimal.js';
import { type Order, today } from '../lib/order.ts';
import type { Result } from '../lib/calculator.ts';
export type Editor = { o: Order; set: (patch: Partial<Order>) => void };
export type Amount = Decimal | number | null;
export const num = (v: Amount, places = 2) =>
  v === null ? '—' : Number(v).toLocaleString('en-NG', { maximumFractionDigits: places });
export const ngn = (v: Amount) =>
  v === null
    ? '—'
    : (Number(v) < 0 ? '−' : '') +
      '₦' +
      Math.abs(Number(v)).toLocaleString('en-NG', {
        minimumFractionDigits: Number.isInteger(Number(v)) ? 0 : 2,
        maximumFractionDigits: 2,
      });
export const pct = (v: Amount) => (v === null ? '—' : num(v, 2) + '%');
export const title = (o: Order) =>
  o.products[0].name + (o.products.length > 1 ? ' + ' + (o.products.length - 1) + ' more' : '');
export function Field({
  label,
  value,
  on,
  type = 'number',
  placeholder,
  required,
  max = 100,
  step = 'any',
  min = '0',
  limit,
}: {
  label: string;
  value: string;
  on: (s: string) => void;
  type?: string;
  placeholder?: string;
  required?: boolean;
  max?: number;
  step?: string;
  min?: string;
  limit?: string;
}) {
  return (
    <label>
      {label}
      <input
        className="field-input"
        type={type}
        inputMode={type === 'number' ? (step === '1' ? 'numeric' : 'decimal') : undefined}
        step={type === 'number' ? step : undefined}
        min={type === 'number' ? min : undefined}
        max={limit}
        required={required}
        placeholder={placeholder}
        maxLength={max}
        value={value}
        onChange={(e) => on(e.target.value)}
      />
    </label>
  );
}
export function Choice<T extends string>({
  label,
  value,
  on,
  options,
  required,
}: {
  label: string;
  value: T;
  on: (s: T) => void;
  options: Partial<Record<T, string>>;
  required?: boolean;
}) {
  return (
    <label>
      {label}
      <select
        className="field-input"
        value={value}
        required={required}
        onChange={(e) => on(e.target.value as T)}
      >
        {Object.entries(options).map(([k, v]) => (
          <option key={k} value={k}>
            {String(v)}
          </option>
        ))}
      </select>
    </label>
  );
}
export function Modal({
  title,
  close,
  children,
}: {
  title: string;
  close: () => void;
  children: ReactNode;
}) {
  const ref = useRef<HTMLDialogElement>(null);
  useEffect(() => {
    const d = ref.current!;
    d.showModal();
    return () => d.close();
  }, []);
  return (
    <dialog
      aria-label={title}
      ref={ref}
      onCancel={(e) => {
        e.preventDefault();
        close();
      }}
    >
      <div className="row">
        <h2>{title}</h2>
        <button type="button" aria-label="Close dialog" onClick={close}>
          <X />
        </button>
      </div>
      {children}
    </dialog>
  );
}
export function Line({ name, value }: { name: string; value: ReactNode }) {
  return (
    <div className="row line">
      <span>{name}</span>
      <strong>{value}</strong>
    </div>
  );
}
export function Provenance({ o }: { o: Order }) {
  return (
    <div className={o.rateDate < today() ? 'notice' : 'hint'}>
      Manual inputs · {o.rateDate}{' '}
      {o.rateDate < today() ? '· Older quote. Recheck rates before paying.' : ''}{' '}
      {o.source && <div>{o.source}</div>}
    </div>
  );
}
export function Totals({ r }: { r: Result }) {
  const b = r.base;
  return (
    <>
      <Line name="Landed cost" value={ngn(b.cost)} />
      {b.lines.length === 1 && <Line name="Cost per item" value={ngn(b.lines[0].unit)} />}
      <Line name="Sales" value={ngn(b.sales)} />
      <Line name="Estimated profit" value={ngn(b.profit)} />
      <Line name="Profit margin" value={pct(b.margin)} />
    </>
  );
}
export const currencies = { USD: 'USD · Dollar', CNY: 'CNY · Yuan', NGN: 'NGN · Naira' };
export const cet = 'https://cet.customs.gov.ng/';
export const ncs = 'https://www.customs.gov.ng/exchange-rate';
export const dutyTool = 'https://tip.nsw.gov.ng/trade-tools/duty-calculator';
export const act =
  'https://irs.tr.gov.ng/wp-content/uploads/2026/09/Gazette-NIGERIA-TAX-ACT-2025_compressed.pdf#page=88';
export const carrier = 'https://www.maersk.com/local-information/imea/nigeria/import';
export function Link({ url, children }: { url: string; children: ReactNode }) {
  return (
    <a href={url} target="_blank" rel="noreferrer">
      {children}
    </a>
  );
}
