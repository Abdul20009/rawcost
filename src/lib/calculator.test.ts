import { describe, it, expect } from 'vitest';
import { calculate, estimate, reconcile } from './calculator.ts';
import { sample, blank, newProduct, duplicate, trackingTerms, type Order } from './order.ts';
import { quote } from './quote.ts';
import { buildPdf } from './pdfQuote.ts';

const item = (price: string, qty = '1', sell = '') => ({
  ...newProduct(),
  name: 'Charger',
  qty,
  price,
  sell,
  duty: '10',
  vat: '7.5',
});
const manual: Order = {
  ...blank(),
  products: [item('10', '1000', '36000')],
  freight: '1750',
  insurance: '250',
  usd: '1680',
  customsUsd: '1545',
  cover: 'itemised',
  surcharge: '7',
  fob: '4',
  etls: '0.5',
  deposit: '3600',
  paidFx: '1600',
  local: '1100000',
  days: '7',
  daily: '65000',
  free: '5',
};
const local: Order = {
  ...blank(),
  currency: 'NGN',
  freightCurrency: 'NGN',
  products: [item('100', '10', '150')],
  freight: '0',
  cover: 'quoted',
  quote: '0',
};
describe('customs examples using hypothetical rates', () => {
  it('retains the original 12,000 CIF worked example', () => {
    const t = calculate({ ...manual, customsUsd: '1' }).base.lines[0].tax!;
    expect(
      [t.value, t.duty, t.surcharge, t.fobFee, t.etls, t.vatBase, t.vat, t.total].map(Number),
    ).toEqual([12000, 1200, 84, 400, 60, 13744, 1030.8, 2774.8]);
  });
  it('supports a single 1% fee instead and explicit VAT relief', () => {
    expect(+calculate({ ...manual, customsUsd: '1', fob: '1' }).base.customs).toBe(2452.3);
    expect(
      +calculate({ ...manual, customsUsd: '1', products: [{ ...item('10000'), vat: '0' }] }).base
        .customs,
    ).toBe(1744);
  });
  it('separates official valuation and actual spending, including stress tests', () => {
    const risk = { freightFx: '', fx: '1800', days: '10', uplift: '20', local: '1200000' };
    const r = calculate({ ...manual, whatIf: [risk, risk] });
    expect(+r.base.customs).toBe(2774.8 * 1545);
    expect(+r.base.goods).toBe(16512000);
    expect(+r.base.shipping).toBe(3360000);
    expect(+r.base.delay).toBe(130000);
    expect(+r.alternatives[0].customs).toBeCloseTo(3329.76 * 1545, 2);
    expect(+r.alternatives[0].goods).toBe(17280000);
    expect(+r.alternatives[0].delay).toBe(325000);
    expect(+r.alternatives[0].local).toBe(1200000);
  });
  it('taxes mixed tariff lines separately with extra pre-VAT charges', () => {
    const r = calculate({
      ...manual,
      products: [
        { ...item('1'), vat: '0', levy: '5' },
        { ...item('1'), duty: '0', extraTax: '20' },
      ],
      deposit: '',
      freight: '0',
      insurance: '0',
      customsUsd: '1000',
    });
    expect(r.base.lines.map((l) => +l.customs)).toEqual([202, 144.88]);
  });
});
describe('end-to-end planning arithmetic', () => {
  it('applies the sample deposit to goods only, calculates profit and independent exchange exposure', () => {
    const r = calculate(sample());
    expect(
      [
        r.invoice,
        r.paid,
        r.paidCost,
        r.balance,
        r.base.goods,
        r.base.shipping,
        r.base.cost,
        r.base.profit,
        r.base.margin,
      ].map(Number),
    ).toEqual([2000, 600, 120000, 1400, 414000, 126000, 549000, 201000, 26.8]);
    expect(Number(r.breakEven('CNY'))).toBeCloseTo(353.57142857, 6);
    expect(Number(r.breakEven('USD'))).toBeCloseTo(3892.85714286, 6);
  });
  it('rejects a hidden second customs quote', () => {
    expect(estimate({ ...manual, quote: '1000' }).result).toBeNull();
  });
  it('matches the mixed LCL browser order and reconciles the complete final bill', () => {
    const o: Order = {
      ...manual,
      mode: 'LCL',
      port: 'APAPA',
      basis: 'cbm',
      freight: '40',
      insurance: '',
      cover: 'quoted',
      quote: '20000',
      local: '',
      days: '',
      deposit: '30',
      usd: '1500',
      paidFx: '1400',
      products: [
        { ...item('7', '10', '25000'), measure: '0.25' },
        { ...item('3', '20', '11500'), measure: '0.75' },
      ],
    };
    const b = calculate(o).base;
    expect([b.goods, b.shipping, b.customs, b.cost, b.sales, b.profit].map(Number)).toEqual([
      192000, 60000, 20000, 272000, 480000, 208000,
    ]);
    expect(b.lines.map((l) => +l.transport)).toEqual([15000, 45000]);
    const a = reconcile({
      goods: '195000',
      shipping: '62000',
      customs: '24000',
      local: '10000',
      delay: '30000',
      other: '2000',
      sales: '470000',
      days: '',
      notes: '',
    });
    expect([a.cost, a.profit, a.cost.minus(b.cost), a.profit.minus(b.profit!)].map(Number)).toEqual(
      [323000, 147000, 51000, -61000],
    );
  });
  it('handles per-container quotes with NGN only', () => {
    const r = calculate({
      ...local,
      mode: 'FCL_40FT',
      port: 'LEKKI',
      basis: 'container',
      containers: '2',
      freight: '1200000',
    });
    expect(+r.base.cost).toBe(2401000);
    expect(r.breakEven('USD')).toBeNull();
  });
  it('distributes indivisible kobo once across three products', () => {
    const b = calculate({
      ...local,
      products: [item('1'), item('1'), item('1')],
      freight: '1',
      quote: '1',
      local: '1',
    }).base;
    expect(+b.cost).toBe(6);
    expect(b.lines.map((l) => +l.cost)).toEqual([1.99, 2.02, 1.99]);
  });
  it('does not apply unquoted customs in an inclusive quote', () => {
    const r = calculate({ ...sample(), fob: '4', etls: '0.5', surcharge: '7', customsUsd: '2000' });
    expect(+r.base.customs).toBe(0);
  });
  it('keeps unpaid freight exposed when the supplier was paid in full', () => {
    const r = calculate({ ...manual, deposit: '10000' });
    expect(+r.balance).toBe(0);
    expect(+r.exposure('USD')).toBe(2000);
    expect(+r.breakEven('USD')!).toBeCloseTo(1680 + Number(r.base.profit) / 2000, 6);
    expect(
      calculate({ ...manual, deposit: '10000', freight: '0', insurance: '0', usd: '' }).breakEven(
        'USD',
      ),
    ).toBeNull();
  });
  it('handles exact delay and FX boundaries, including zero profit', () => {
    const r = calculate({ ...local, days: '10', free: '5', daily: '100' });
    expect(+r.days!).toBe(5);
    expect(+r.base.profit!).toBe(0);
    expect(+calculate({ ...local, days: '11', free: '5', daily: '100' }).base.profit!).toBe(-100);
    const fx = calculate({ ...local, currency: 'USD', usd: '1.5' });
    expect(+fx.breakEven('USD')!).toBe(1.5);
    expect(+fx.base.profit!).toBe(0);
  });
  it('omits unknown profits and undefined margins', () => {
    expect(calculate({ ...local, products: [item('10')] }).base.profit).toBeNull();
    const b = calculate({ ...local, products: [item('10', '1', '0')] }).base;
    expect(+b.profit!).toBe(-10);
    expect(b.margin).toBeNull();
  });
  it.each([
    { deposit: '2001', depositMode: 'amount' },
    { deposit: '101' },
    { paidFx: '0' },
    { usd: '' },
    { cny: '0' },
    { daily: '-2' },
    { local: '5' },
    { insurance: '1' },
    { quote: '10' },
    { freight: '1e9' },
    { freight: 'Infinity' },
    { products: [] },
    { products: [item('1', '0')] },
    { products: [item('1', '1.5')] },
    { products: [{ ...item('3'), hs: 'NOT VALID' }] },
    { expenses: [{ name: '', cost: '42' }] },
    { arrival: '2026-02-30' },
    { status: 'Closed' },
  ])('rejects invalid values %#', (patch) => {
    expect(estimate({ ...sample(), ...patch } as Order).result).toBeNull();
  });
  it('does not multiply total invoice lines by quantity again', () => {
    const r = calculate({ ...local, priceMode: 'total', products: [item('1500', '10', '200')] });
    expect(+r.invoice).toBe(1500);
    expect(+r.base.lines[0].unit).toBe(150);
    expect(+r.base.profit!).toBe(500);
  });
  it('preserves the original estimate when tracking terms change', () => {
    const o = { ...manual, trackingFree: '2', trackingDaily: '150000' };
    expect(trackingTerms(o)).toEqual({ free: '2', daily: '150000' });
    expect(+calculate(o).base.delay).toBe(130000);
    expect(duplicate(o).trackingDaily).toBe('');
  });
  it('models independent changes to the freight rate', () => {
    const o = sample();
    o.whatIf[0].freightFx = '1650';
    expect(+calculate(o).alternatives[0].cost).toBe(561600);
  });
  it('does not carry over client identifiers, payments, tracking or bills on duplication', () => {
    const copy = duplicate({
      ...manual,
      client: 'test',
      phone: '123',
      tracking: 'secret',
      status: 'Delivered',
    });
    expect([copy.client, copy.phone, copy.tracking, copy.deposit, copy.status]).toEqual([
      '',
      '',
      '',
      '',
      'Estimate',
    ]);
  });
  it('shares cost only and paginates a 40-product sample', () => {
    const q = quote(
      {
        ...sample(),
        products: Array.from({ length: 40 }, () => ({
          ...sample().products[0],
          name: 'Cable '.repeat(15),
        })),
        tracking: 'PRIVATE',
      },
      true,
    );
    expect(q.text).not.toMatch(/PRIVATE|profit|margin|7500/i);
    expect(q.heading).toContain('SAMPLE');
    const doc = buildPdf(q, '');
    expect(doc.getNumberOfPages()).toBeGreaterThan(1);
    expect(doc.output()).toContain('%PDF');
  });
});
