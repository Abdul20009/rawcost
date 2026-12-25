import type Decimal from 'decimal.js';
import {
  MoneyDecimal as D,
  productValue,
  decimal as d,
  depositAmount,
  orderSchema,
  type Order,
  type Actual,
} from './order.ts';

const money = (x: Decimal) => x.toDecimalPlaces(2);
const sum = (values: Decimal[]) => values.reduce((a, b) => a.plus(b), new D(0));
const percent = (amount: Decimal, rate: string) => money(amount.times(rate || 0).div(100));

// Round cumulative shares to kobo. The final boundary is exactly the invoice total.
export function distribute(amount: Decimal, weights: Decimal[]) {
  const total = sum(weights);
  let through = new D(0),
    assigned = new D(0);
  return weights.map((weight, i) => {
    through = through.add(weight);
    const end = i === weights.length - 1 ? money(amount) : money(amount.mul(through).div(total));
    const share = end.minus(assigned);
    assigned = end;
    return share;
  });
}

export function calculateCustomsBreakdown(
  value: Decimal,
  fob: Decimal,
  product: Order['products'][number],
  o: Order,
) {
  const duty = percent(value, product.duty);
  const surcharge = percent(duty, o.surcharge);
  const fobFee = percent(fob, o.fob);
  const etls = percent(value, o.etls);
  const levy = percent(value, product.levy);
  const other = money(d(product.extraTax));
  const beforeVat = sum([duty, surcharge, fobFee, etls, levy, other]);
  const vatBase = value.add(beforeVat);
  const vat = percent(vatBase, product.vat);
  return {
    value,
    fob,
    duty,
    surcharge,
    fobFee,
    etls,
    levy,
    other,
    vatBase,
    vat,
    total: beforeVat.plus(vat),
  };
}

export function calculate(input: Order) {
  const o = orderSchema.parse(input);
  const values = o.products.map((p) => productValue(o, p));
  const invoice = sum(values);
  const measures = o.products.map((p) => d(p.measure));
  const measured = o.basis === 'kg' || o.basis === 'cbm';
  const units = measured ? sum(measures) : new D(o.basis === 'container' ? o.containers : 1);
  const freight = units.mul(o.freight);
  const insurance = d(o.insurance);
  const shipping = freight.plus(insurance);
  const paid = depositAmount(o, invoice);
  const balance = invoice.minus(paid);
  const paidCost = money(paid.mul(o.currency === 'NGN' ? 1 : o.paidFx || 0));
  const other = sum(o.expenses.map((e) => money(d(e.cost))));
  const sales = o.products.every((p) => p.sell !== '')
    ? sum(o.products.map((p) => money(d(p.sell).mul(p.qty))))
    : null;
  const exposure = (c: string) =>
    (o.currency === c ? balance : new D(0)).plus(o.freightCurrency === c ? shipping : 0);
  const fx = (c: string, customs = false) =>
    c === 'NGN'
      ? new D(1)
      : c === 'USD'
        ? d(customs ? o.customsUsd : o.usd)
        : d(customs ? o.customsCny : o.cny);
  const splitFreight = (rate: Decimal) =>
    distribute(freight.mul(rate), measured ? measures : values);
  const splitInsurance = (rate: Decimal) => distribute(insurance.mul(rate), values);
  const quoted = distribute(o.cover === 'quoted' ? d(o.quote) : new D(0), values);
  function scenario(r?: Order['whatIf'][number]) {
    const rate = (c: string) =>
      c === o.currency && c !== 'NGN' && r?.fx
        ? d(r.fx)
        : c !== o.currency && c !== 'NGN' && r?.freightFx
          ? d(r.freightFx)
          : fx(c);
    const uplift = d(o.cover === 'itemised' ? r?.uplift || '0' : '0')
      .div(100)
      .plus(1);
    const goods = paidCost.add(money(balance.mul(rate(o.currency))));
    const purchase = distribute(goods, values);
    const transit = splitFreight(rate(o.freightCurrency));
    const cover = splitInsurance(rate(o.freightCurrency));
    const assessedFreight = splitFreight(fx(o.freightCurrency, true).mul(uplift));
    const assessedInsurance = splitInsurance(fx(o.freightCurrency, true).mul(uplift));
    const local = money(d(r?.local || o.local));
    const days = Math.max(0, Number(r?.days || o.days) - Number(o.free));
    const delay = money(d(o.daily).times(days));
    const shared = distribute(sum([local, delay, other]), values);
    const lines = o.products.map((p, i) => {
      const fob = money(values[i].mul(fx(o.currency, true)).mul(uplift));
      const tax =
        o.cover === 'itemised'
          ? calculateCustomsBreakdown(
              sum([fob, assessedFreight[i], assessedInsurance[i]]),
              fob,
              p,
              o,
            )
          : null;
      const customs = tax?.total ?? quoted[i];
      const transport = transit[i].plus(cover[i]);
      const cost = sum([purchase[i], transport, customs, shared[i]]);
      const profit = p.sell ? money(d(p.sell).mul(p.qty)).minus(cost) : null;
      return {
        product: p,
        goods: purchase[i],
        transport,
        customs,
        tax,
        shared: shared[i],
        cost,
        unit: cost.div(p.qty),
        profit,
      };
    });
    const customs = sum(lines.map((l) => l.customs));
    const shippingCost = sum(lines.map((l) => l.transport));
    const cost = sum(lines.map((l) => l.cost));
    const profit = sales?.minus(cost) ?? null;
    if (cost.isZero())
      throw new Error('Order exceeds the available precision. Check quantities and rates.');
    if (cost.gt('9999999999999') || sales?.gt('9999999999999'))
      throw new Error('Order exceeds the ₦9,999,999,999,999 limit.');
    return {
      lines,
      goods,
      shipping: shippingCost,
      customs,
      days,
      local,
      delay,
      other,
      cost,
      sales,
      profit,
      margin: sales?.gt(0) ? profit!.mul(100).div(sales) : null,
    };
  }
  const base = scenario();
  const breakEven = (c: 'USD' | 'CNY') => {
    const due = exposure(c);
    if (!base.profit || due.isZero()) return null;
    const variable = (o.currency === c ? base.goods.minus(paidCost) : new D(0)).plus(
      o.freightCurrency === c ? base.shipping : 0,
    );
    return base.profit.plus(variable).div(due);
  };
  const days = base.profit && +o.daily ? base.profit.plus(base.delay).div(o.daily).floor() : null;
  return {
    invoice,
    freight,
    shipping,
    paid,
    paidCost,
    balance,
    exposure,
    base,
    breakEven,
    days,
    alternatives: o.whatIf.map((r) => scenario(r)),
  };
}
export type Result = ReturnType<typeof calculate>;
export function reconcile(a: Actual) {
  const goods = money(d(a.goods)),
    shipping = money(d(a.shipping)),
    customs = money(d(a.customs)),
    local = money(d(a.local)),
    delay = money(d(a.delay)),
    other = money(d(a.other)),
    sales = money(d(a.sales));
  const cost = sum([goods, shipping, customs, local, delay, other]);
  const profit = sales.minus(cost);
  return {
    goods,
    shipping,
    customs,
    local,
    delay,
    other,
    sales,
    cost,
    profit,
    margin: sales.gt(0) ? profit.mul(100).div(sales) : null,
  };
}
export function estimate(o: Order): { result: Result | null; error: string } {
  try {
    return { result: calculate(o), error: '' };
  } catch (e) {
    const first = (e as { issues?: { path: string[]; message: string }[] }).issues?.[0];
    return {
      result: null,
      error: first
        ? first.message
        : e instanceof Error && e.message.startsWith('Order exceeds')
          ? e.message
          : 'Check the amounts and percentages.',
    };
  }
}
