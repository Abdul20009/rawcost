import { calculate } from './calculator.ts';
import { decimal, modes, today, type Order } from './order.ts';
import { PORT_LABELS } from './format.ts';
export function quote(o: Order, sample: boolean) {
  const r = calculate(o),
    b = r.base;
  const money = (x: typeof b.cost) =>
    'NGN ' +
    x.toNumber().toLocaleString('en-NG', { minimumFractionDigits: 2, maximumFractionDigits: 2 });
  const heading = (sample ? 'SAMPLE | ' : '') + 'Landed cost estimate';
  const products = b.lines.map((l) => [
    l.product.name + (l.product.hs ? ' (HS ' + l.product.hs + ')' : ''),
    l.product.qty,
    money(l.unit),
    money(l.cost),
  ]);
  const costs = [
    ['Goods', money(b.goods)],
    ['Freight & insurance', money(b.shipping)],
    ['Customs & taxes', o.cover === 'included' ? 'Included in freight' : money(b.customs)],
    ['Port & delivery', money(b.local)],
    ['Storage & delay', money(b.delay)],
    ...o.expenses.map((e) => [e.name, money(decimal(e.cost))]),
    ['Total landed cost', money(b.cost)],
  ];
  const notes = [
    [o.agency || 'RawCost', o.license && 'Licence ' + o.license, o.contact, o.address]
      .filter(Boolean)
      .join(' | '),
    o.client && 'Prepared for ' + o.client,
    'Issued ' + today() + ' | ' + modes[o.mode].replace('·', '-') + ' | ' + PORT_LABELS[o.port],
    'Manual rates dated ' +
      o.rateDate +
      (o.rateDate < today() ? ' (older quote, please reconfirm)' : '') +
      (o.source ? ' | ' + o.source : ''),
    ...(['USD', 'CNY'] as const)
      .filter((c) => o.currency === c || (o.freightCurrency === c && r.shipping.gt(0)))
      .map((c) =>
        [
          c + ' to NGN',
          r.exposure(c).gt(0) && 'purchase ' + (c === 'USD' ? o.usd : o.cny),
          o.cover === 'itemised' && 'Customs ' + (c === 'USD' ? o.customsUsd : o.customsCny),
        ]
          .filter(Boolean)
          .join(' | '),
      ),
    r.paid.gt(0) && o.currency !== 'NGN'
      ? 'Goods deposit converted at NGN ' + o.paidFx + ' per ' + o.currency
      : '',
    ...(o.cover === 'itemised'
      ? [
          'Duty and levy basis: CIF. Surcharge ' +
            o.surcharge +
            '% of duty, ETLS ' +
            o.etls +
            '% of CIF, FOB charge ' +
            o.fob +
            '% of goods.',
          ...b.lines.map(
            ({ product: p, customs }) =>
              p.name +
              ' | Duty ' +
              p.duty +
              '%, levy ' +
              (p.levy || '0') +
              '%, other tax NGN ' +
              (p.extraTax || '0') +
              ', VAT ' +
              p.vat +
              '% | ' +
              money(customs),
          ),
        ]
      : []),
    'Customs ' +
      (o.cover === 'itemised'
        ? 'estimated per line'
        : o.cover === 'included'
          ? 'included'
          : 'quoted separately') +
      '. Freight split by ' +
      (o.basis === 'kg' ? 'weight' : o.basis === 'cbm' ? 'volume' : 'goods value') +
      '. Other shared costs split by goods value.',
    o.notes,
    'Planning estimate only. Confirm rates and charges before paying. This is not a Customs assessment.',
  ].filter(Boolean) as string[];
  return {
    heading,
    products,
    costs,
    notes,
    text: [
      heading,
      ...notes.slice(0, o.client ? 3 : 2),
      ...products.map(([name, n, unit]) => n + ' x ' + name + ' @ ' + unit),
      ...costs.map((row) => row.join(' - ')),
      ...notes.slice(o.client ? 3 : 2),
    ].join('\n'),
  };
}
