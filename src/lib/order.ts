import { z } from 'zod';
import Decimal from 'decimal.js';

export const currency = z.enum(['USD', 'CNY', 'NGN']);
export const modes = {
  AIR_CARGO: 'Air freight',
  LCL: 'Sea · shared container',
  FCL_20FT: 'Sea · full 20 ft',
  FCL_40FT: 'Sea · full 40 ft',
};
export const bases = {
  flat: 'Whole shipment',
  kg: 'Per kg',
  cbm: 'Per cubic metre (CBM)',
  container: 'Per container',
};
export const documents = [
  'Invoice',
  'Packing list',
  'Bill of lading / air waybill',
  'Form M',
  'PAAR',
  'Product permits',
];
export const statuses = ['Estimate', 'In transit', 'At port', 'Delivered', 'Closed'] as const;
export const today = (now = Date.now()) => new Date(now + 3600000).toISOString().slice(0, 10);
export const MoneyDecimal = Decimal.clone({ precision: 36, rounding: Decimal.ROUND_HALF_UP });
export const decimal = (s: string) => new MoneyDecimal(s || '0');
const number = z
  .string()
  .regex(/^\d{1,12}(\.\d{1,6})?$/, 'Use a positive number or zero, with up to 6 decimal places.');
const optional = z.union([z.literal(''), number]);
const percent = number.refine((s) => +s <= 100, 'Percentage cannot exceed 100.');
const positive = number.refine((s) => +s > 0, 'Enter a number above zero.');
const count = z.string().regex(/^\d{1,7}$/, 'Enter a whole number up to 9,999,999.');
const quantity = count.refine((s) => +s > 0, 'Enter at least one unit.');
const label = z.string().trim().min(1, 'Enter a name.').max(100);
const product = z.object({
  name: label,
  qty: quantity,
  price: positive,
  sell: optional,
  measure: optional,
  hs: z
    .string()
    .regex(
      /^(?:\d{6}(?:\d{2}){0,2}|\d{4}\.\d{2}(?:\.\d{2}){0,2})?$/,
      'Use a 6, 8 or 10 digit HS code.',
    ),
  duty: optional,
  vat: optional,
  levy: optional,
  extraTax: optional,
});
export const actualKeys = [
  'goods',
  'shipping',
  'customs',
  'local',
  'delay',
  'other',
  'sales',
] as const;
export const actualLabels = {
  goods: 'Goods including deposit',
  shipping: 'Freight & insurance',
  customs: 'Customs & taxes',
  local: 'Port & delivery',
  delay: 'Storage & delay',
  other: 'Other expenses',
  sales: 'Final sales',
};
const cash = z.string().regex(/^\d{1,12}(\.\d{1,2})?$/, 'Enter an amount in naira and kobo.');
const actual = z.object({
  goods: cash,
  shipping: cash,
  customs: cash,
  local: cash,
  delay: cash,
  other: cash,
  sales: cash,
  days: z.union([count, z.literal('')]),
  notes: z.string().max(800),
});
const risk = z.object({
  freightFx: optional.default(''),
  fx: optional,
  days: z.union([count, z.literal('')]),
  uplift: optional,
  local: optional,
});
export const orderSchema = z
  .object({
    priceMode: z.enum(['each', 'total']).default('each'),
    products: z.array(product).min(1).max(40),
    currency,
    freightCurrency: currency,
    usd: optional,
    cny: optional,
    customsUsd: optional,
    customsCny: optional,
    source: z.string().max(180),
    rateDate: z.iso.date(),
    deposit: optional,
    depositMode: z.enum(['amount', 'percent']),
    paidFx: optional,
    mode: z.enum(['AIR_CARGO', 'LCL', 'FCL_20FT', 'FCL_40FT']),
    port: z.enum(['APAPA', 'TINCAN', 'LEKKI', 'MMIA_AIR']),
    basis: z.enum(['flat', 'kg', 'cbm', 'container']),
    containers: quantity,
    freight: number,
    insurance: optional,
    cover: z.enum(['', 'included', 'quoted', 'itemised']),
    quote: optional,
    surcharge: optional,
    etls: optional,
    fob: optional,
    local: optional,
    daily: optional,
    days: z.union([count, z.literal('')]),
    free: z.union([count, z.literal('')]),
    expenses: z.array(z.object({ name: label, cost: positive })).max(30),
    target: percent,
    whatIf: z.tuple([risk, risk]),
    trackingFree: z.union([count, z.literal('')]).default(''),
    trackingDaily: optional.default(''),
    status: z.enum(statuses),
    arrival: z.union([z.iso.date(), z.literal('')]),
    tracking: z.string().max(100),
    docs: z
      .array(
        z.object({
          state: z.enum(['Missing', 'Received', 'Checked', 'Mismatch', 'Not needed']),
          note: z.string().max(300),
        }),
      )
      .length(documents.length),
    actual: actual.nullable(),
    client: z.string().max(100),
    phone: z.string().max(35),
    notes: z.string().max(600),
    agency: z.string().max(90),
    contact: z.string().max(150),
    license: z.string().max(50),
    address: z.string().max(150),
    reviewed: z.boolean(),
    reminder: z.enum(['', 'WHATSAPP', 'EMAIL']),
    recipient: z.string().max(120),
  })
  .strict()
  .superRefine((o, ctx) => {
    const issue = (message: string) => ctx.addIssue({ code: 'custom', message });
    const needed = (s: string) => !s || !+s;
    if (o.rateDate > today()) issue('The rate date cannot be in the future.');
    if (!o.cover) issue('Choose how customs is paid.');
    if (o.cover === 'itemised' && +o.quote)
      issue('Clear the separate bill before calculating itemised charges.');
    if (o.cover === 'quoted' && !o.quote)
      issue('Enter the separate customs bill or quote, even if zero.');
    if (
      o.cover === 'included' &&
      (+o.quote || +o.local || +o.insurance || o.whatIf.some((r) => +r.local))
    )
      issue('Remove charges covered by the all-inclusive quote.');
    if ((o.mode === 'AIR_CARGO') !== (o.port === 'MMIA_AIR')) issue('Check the arrival port.');
    if (o.basis === 'container' && !o.mode.startsWith('FCL'))
      issue('Choose a full container for per-container pricing.');
    if (o.basis === 'kg' || o.basis === 'cbm') {
      if (o.products.some((p) => needed(p.measure)))
        issue('Enter the total billable weight or volume of each product.');
    }
    if (
      o.products.length === 0 ||
      o.products.length > 40 ||
      !optional.safeParse(o.deposit).success ||
      o.products.some(
        (p) => !positive.safeParse(p.price).success || !quantity.safeParse(p.qty).success,
      )
    )
      return;
    const goods = MoneyDecimal.sum(...o.products.map((p) => productValue(o, p)));
    const paid = depositAmount(o, goods);
    if (paid.gt(goods)) issue('The deposit cannot exceed the goods invoice.');
    if (paid.gt(0) && o.currency !== 'NGN' && needed(o.paidFx))
      issue('Enter the exchange rate paid for the deposit.');
    const shipping = +o.freight > 0 || +o.insurance > 0;
    for (const c of ['USD', 'CNY'] as const) {
      const usedByFreight = shipping && o.freightCurrency === c;
      if (
        ((o.currency === c && paid.lt(goods)) || usedByFreight) &&
        needed(c === 'USD' ? o.usd : o.cny)
      )
        issue('Enter the purchase rate for ' + c + '.');
      if (
        o.cover === 'itemised' &&
        (o.currency === c || usedByFreight) &&
        needed(c === 'USD' ? o.customsUsd : o.customsCny)
      )
        issue('Enter the Customs rate for ' + c + '.');
    }
    if (o.cover === 'itemised') {
      if ([o.surcharge, o.etls, o.fob].some((s) => !s || +s > 100))
        issue('Confirm the three customs percentages, including any zeros.');
      for (const p of o.products) {
        if (!p.duty || !p.vat || +p.duty > 100 || +p.vat > 100 || +p.levy > 100)
          issue('Check duty, VAT and levy percentages for ' + p.name + '.');
      }
    }
    if ((+o.days || +o.daily) && o.free === '') issue('Enter the agreed free days, even if zero.');
    if (+o.days > +o.free && !+o.daily)
      issue('Enter a daily charge for the days beyond free time.');
    if (
      o.whatIf.some(
        (r) =>
          (r.fx !== '' && !+r.fx) ||
          (r.freightFx !== '' && !+r.freightFx) ||
          +r.uplift > 500 ||
          (+r.days > +o.free && !+o.daily),
      )
    )
      issue('Check the what-if rate, valuation and delay charge.');
    if ((o.status === 'Closed') !== !!o.actual) issue('Use the final bill to close this order.');
    if (o.status === 'At port' && !o.free && !o.trackingFree)
      issue('Enter the agreed free days, even if zero.');
    if (o.status === 'At port' && (!o.arrival || o.arrival > today()))
      issue('Enter the actual arrival date, today or earlier.');
    if (o.reminder && o.status === 'At port' && !(o.trackingDaily || o.daily))
      issue('Confirm a daily rate before enabling reminders.');
    if (o.reminder === 'EMAIL' && !z.email().safeParse(o.recipient).success)
      issue('Enter a valid email for reminders.');
    if (o.reminder === 'WHATSAPP' && !/^\+[1-9]\d{7,14}$/.test(o.recipient))
      issue('Use a number with country code, e.g. +234…');
  });
export type Order = z.infer<typeof orderSchema>;
export type Product = Order['products'][number];
export type Actual = NonNullable<Order['actual']>;
export type Saved = { id: string; revision: number; updated: string; order: Order };
export function productValue(o: Order, p: Product) {
  return decimal(p.price).mul(o.priceMode === 'total' ? 1 : p.qty);
}
export function depositAmount(o: Order, goods: Decimal) {
  return o.depositMode === 'percent' ? goods.mul(o.deposit || 0).div(100) : decimal(o.deposit);
}
export const newProduct = (): Product => ({
  name: '',
  qty: '',
  price: '',
  sell: '',
  measure: '',
  hs: '',
  duty: '',
  vat: '',
  levy: '',
  extraTax: '',
});
export const noRisk = () => ({ freightFx: '', fx: '', days: '', uplift: '', local: '' });
export const blank = (): Order => ({
  priceMode: 'each',
  products: [newProduct()],
  currency: 'USD',
  freightCurrency: 'USD',
  usd: '',
  cny: '',
  customsUsd: '',
  customsCny: '',
  source: '',
  rateDate: today(),
  deposit: '',
  depositMode: 'amount',
  paidFx: '',
  mode: 'AIR_CARGO',
  port: 'MMIA_AIR',
  basis: 'flat',
  containers: '1',
  freight: '',
  insurance: '',
  cover: '',
  quote: '',
  surcharge: '',
  etls: '',
  fob: '',
  local: '',
  daily: '',
  days: '',
  free: '',
  expenses: [],
  target: '15',
  whatIf: [noRisk(), noRisk()],
  status: 'Estimate',
  arrival: '',
  tracking: '',
  trackingFree: '',
  trackingDaily: '',
  docs: documents.map(() => ({ state: 'Missing', note: '' })),
  actual: null,
  client: '',
  phone: '',
  notes: '',
  agency: '',
  contact: '',
  license: '',
  address: '',
  reviewed: false,
  reminder: '',
  recipient: '',
});
export const sample = (): Order => ({
  ...blank(),
  currency: 'CNY',
  cny: '210',
  usd: '1500',
  basis: 'kg',
  freight: '7',
  cover: 'included',
  depositMode: 'percent',
  deposit: '30',
  paidFx: '200',
  products: [
    { ...newProduct(), name: 'USB chargers', qty: '100', price: '20', sell: '7500', measure: '12' },
  ],
  expenses: [{ name: 'Delivery to shop', cost: '9000' }],
  source: 'Illustration only',
});
export function trackingTerms(o: Order) {
  return { free: o.trackingFree || o.free, daily: o.trackingDaily || o.daily };
}
export function duplicate(o: Order): Order {
  const fresh = blank();
  return {
    ...o,
    docs: fresh.docs,
    actual: null,
    status: 'Estimate',
    tracking: '',
    trackingFree: '',
    trackingDaily: '',
    arrival: '',
    reminder: '',
    recipient: '',
    reviewed: false,
    client: '',
    phone: '',
    notes: '',
    deposit: '',
    paidFx: '',
  };
}
