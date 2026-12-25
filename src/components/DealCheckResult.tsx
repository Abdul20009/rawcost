import { useState } from 'react';
import { Calculator, MessageSquareWarning } from 'lucide-react';
import { calculate, estimate, type Result } from '../lib/calculator.ts';
import { noRisk, type Order } from '../lib/order.ts';
import {
  Field,
  Line,
  ngn,
  num,
  pct,
  Provenance,
  Totals,
  type Editor,
  Link,
  ncs,
  cet,
} from './Fields.tsx';

function Risk({ o, set, r, pending }: { r: Result; pending: (v: boolean) => void } & Editor) {
  const [draft, replace] = useState(o.whatIf);
  function change(next: Order['whatIf']) {
    replace(next);
    pending(JSON.stringify(next) !== JSON.stringify(o.whatIf));
  }
  const { result, error } = estimate({ ...o, whatIf: draft });
  if (
    o.cover === 'included' &&
    !+o.daily &&
    r.exposure('USD').isZero() &&
    r.exposure('CNY').isZero()
  )
    return null;
  return (
    <section className="panel stack">
      <h2>What if costs change?</h2>
      <p>
        Compare two alternatives with your estimate. Blank fields keep your original figures.
        Customs FX and your deposit stay fixed.
      </p>
      <div className="pair">
        {draft.map((s, i) => {
          const update = (patch: Partial<typeof s>) =>
            change(draft.map((v, j) => (i === j ? { ...v, ...patch } : v)) as Order['whatIf']);
          const b = result?.alternatives[i];
          return (
            <div className="group stack" key={i}>
              <h3>Alternative {i + 1}</h3>
              {o.currency !== 'NGN' && r.exposure(o.currency).gt(0) && (
                <Field
                  label={'Unpaid ' + o.currency + ' rate (₦)'}
                  value={s.fx}
                  on={(fx) => update({ fx })}
                  placeholder={o.currency === 'CNY' ? o.cny : o.usd}
                />
              )}
              {o.freightCurrency !== 'NGN' &&
                o.freightCurrency !== o.currency &&
                r.shipping.gt(0) && (
                  <Field
                    label={'Freight ' + o.freightCurrency + ' rate (₦)'}
                    value={s.freightFx}
                    on={(freightFx) => update({ freightFx })}
                    placeholder={o.freightCurrency === 'CNY' ? o.cny : o.usd}
                  />
                )}
              {o.cover === 'itemised' && (
                <Field
                  label="Customs value increase (%)"
                  value={s.uplift}
                  placeholder="0"
                  on={(uplift) => update({ uplift })}
                />
              )}
              {o.cover !== 'included' && (
                <Field
                  label="Port & delivery (₦)"
                  value={s.local}
                  placeholder={o.local || '0'}
                  on={(local) => update({ local })}
                />
              )}
              {+o.daily > 0 && (
                <Field
                  label="Days at port"
                  value={s.days}
                  step="1"
                  placeholder={o.days || '0'}
                  on={(days) => update({ days })}
                />
              )}
              {b && (
                <>
                  <Line name="Cost" value={ngn(b.cost)} />
                  <Line name="Profit" value={ngn(b.profit)} />
                  <Line name="Margin" value={pct(b.margin)} />
                </>
              )}
            </div>
          );
        })}
      </div>
      {!result && <div className="notice">{error}</div>}
      <div className="actions">
        <button
          className="btn-secondary"
          disabled={!result || JSON.stringify(o.whatIf) === JSON.stringify(draft)}
          onClick={() => {
            pending(false);
            set({ whatIf: draft });
          }}
        >
          Apply alternatives
        </button>
        <button onClick={() => change([noRisk(), noRisk()])}>Reset fields</button>
      </div>
    </section>
  );
}
export function DealCheckResult({
  o,
  set,
  report,
  edit,
  pending,
}: { pending: (v: boolean) => void; report: () => void; edit: () => void } & Editor) {
  const r = calculate(o),
    b = r.base;
  return (
    <div className="layout result">
      <div className="stack">
        <section className="panel stack">
          <h2>Cost per product</h2>
          {b.lines.map((l, i) => (
            <details key={i} className="product">
              <summary>
                <span>
                  {l.product.name} × {l.product.qty}
                </span>{' '}
                <strong>{ngn(l.unit)} each</strong>
              </summary>
              <Line name="Goods including deposit" value={ngn(l.goods)} />
              <Line name="Freight & insurance" value={ngn(l.transport)} />
              <Line name="Customs" value={ngn(l.customs)} />
              <Line name="Share of other costs" value={ngn(l.shared)} />
              <Line name="Landed cost" value={ngn(l.cost)} />
              <Line name="Profit on this product" value={ngn(l.profit)} />
              {l.tax && (
                <div className="group">
                  <b>Customs estimate · {l.product.hs || 'HS unconfirmed'}</b>
                  <Line name="FOB" value={ngn(l.tax.fob)} />
                  <Line name="CIF" value={ngn(l.tax.value)} />
                  <Line name={'Duty · ' + l.product.duty + '% of CIF'} value={ngn(l.tax.duty)} />
                  <Line
                    name={'Surcharge · ' + o.surcharge + '% of duty'}
                    value={ngn(l.tax.surcharge)}
                  />
                  <Line name={'FOB fee · ' + o.fob + '%'} value={ngn(l.tax.fobFee)} />
                  <Line name={'ETLS · ' + o.etls + '% of CIF'} value={ngn(l.tax.etls)} />
                  <Line
                    name={'Extra levy · ' + (l.product.levy || 0) + '% of CIF'}
                    value={ngn(l.tax.levy)}
                  />
                  <Line name="Other taxes" value={ngn(l.tax.other)} />
                  <Line name="VAT base" value={ngn(l.tax.vatBase)} />
                  <Line name={'VAT · ' + l.product.vat + '%'} value={ngn(l.tax.vat)} />
                </div>
              )}
            </details>
          ))}
          <small>
            Freight is split by{' '}
            {o.basis === 'kg'
              ? 'billable kg'
              : o.basis === 'cbm'
                ? 'billable volume'
                : 'goods value'}
            . Shared extras, insurance and quoted customs use goods value. Itemised taxes apply per
            product. Totals use full quantities before unit rounding.
          </small>
        </section>
        <section className="panel stack">
          <h2>Where the money goes</h2>
          <Line name={'Goods · ' + o.currency + ' ' + num(r.invoice, 6)} value={ngn(b.goods)} />
          <Line
            name={'Freight & insurance · ' + o.freightCurrency + ' ' + num(r.shipping, 6)}
            value={ngn(b.shipping)}
          />
          <Line
            name="Customs & taxes"
            value={o.cover === 'included' ? 'In freight' : ngn(b.customs)}
          />
          <Line name="Port & delivery" value={ngn(b.local)} />
          <Line name={'Storage · ' + b.days + ' charged days'} value={ngn(b.delay)} />
          {o.expenses.map((e, i) => (
            <Line key={i} name={e.name} value={ngn(+e.cost)} />
          ))}
          <Line name="Total landed" value={ngn(b.cost)} />
          <Provenance o={o} />
          <small>
            Check limits, permits and applicable rates with your agent.{' '}
            <Link url={cet}>NCS tariffs</Link> · <Link url={ncs}>Customs exchange rates</Link>
          </small>
        </section>
        <section className="panel stack">
          <h2>Payments & break-even</h2>
          <Line name={'Deposit · ' + o.currency + ' ' + num(r.paid, 6)} value={ngn(r.paidCost)} />
          {r.paid.gt(0) && o.currency !== 'NGN' && (
            <Line name="Deposit rate" value={'₦' + o.paidFx + ' / ' + o.currency} />
          )}
          <Line name="Supplier balance" value={o.currency + ' ' + num(r.balance, 6)} />
          {(['USD', 'CNY'] as const).map((c) => {
            const due = r.exposure(c),
              limit = r.breakEven(c);
            return due.gt(0) || (o.cover === 'itemised' && c === o.currency) ? (
              <div className="group" key={c}>
                {due.gt(0) && (
                  <Line
                    name={'Unpaid ' + c + ' incl. freight'}
                    value={num(due, 6) + ' at ₦' + (c === 'USD' ? o.usd : o.cny)}
                  />
                )}
                {o.cover === 'itemised' && (
                  <Line name={'Customs ₦/' + c} value={c === 'USD' ? o.customsUsd : o.customsCny} />
                )}
                {limit && (
                  <Line
                    name={'Break-even ₦/' + c}
                    value={limit.isNegative() ? 'Loss even at zero' : num(limit, 4)}
                  />
                )}
              </div>
            ) : null;
          })}
          {r.days && (
            <Line
              name="Max charged days without loss"
              value={r.days.isNegative() ? 'Loss before delay' : num(r.days)}
            />
          )}
          <small>
            Each limit changes one cost at a time. Break-even rates are approximate before kobo
            rounding. Rates include unpaid goods and shipping in that currency.{' '}
            {+o.daily > 0
              ? 'Delay starts after ' + o.free + ' free days at ' + ngn(+o.daily) + ' per day.'
              : 'No daily delay charge modelled.'}{' '}
            Limits assume all units sell.
          </small>
        </section>
        {o.status !== 'Closed' && <Risk pending={pending} o={o} set={set} r={r} />}
      </div>
      <aside className="panel stack sticky">
        <h2>Your estimate</h2>
        <Totals r={r} />
        <div className="summary">
          {!b.profit
            ? 'Add selling prices for every product to see profit.'
            : b.profit.isNegative()
              ? 'Expected sales fall short of landed cost by ' + ngn(b.profit.abs()) + '.'
              : b.profit.isZero()
                ? 'Your sales would just cover landed cost.'
                : b.margin?.gte(o.target)
                  ? 'At these prices you meet your ' + o.target + '% margin target.'
                  : 'Your margin is below your ' + o.target + '% target.'}
        </div>
        <small>
          Profit is sales less the costs entered. Margin divides that profit by sales. Includes
          import VAT as a cost and excludes any unlisted costs or tax credits.
        </small>
        {o.status !== 'Closed' && (
          <button className="btn-secondary" onClick={edit}>
            <Calculator />
            Edit inputs
          </button>
        )}
        <button onClick={report}>
          <MessageSquareWarning />
          Report incorrect maths
        </button>
      </aside>
    </div>
  );
}
