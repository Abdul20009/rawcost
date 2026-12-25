import { useState } from 'react';
import { ArrowRight, Plus, Trash2, Package, Ship, Coins, ReceiptText } from 'lucide-react';
import { api, message } from '../lib/api.ts';
import { bases, modes, newProduct, today, type Product, type Order } from '../lib/order.ts';
import { PORT_LABELS } from '../lib/format.ts';
import { estimate } from '../lib/calculator.ts';
import {
  Field,
  Choice,
  currencies,
  Link,
  Totals,
  act,
  cet,
  ncs,
  dutyTool,
  carrier,
  num,
  type Editor,
} from './Fields.tsx';

function Match({ product, change }: { product: Product; change: (p: Partial<Product>) => void }) {
  const [info, setInfo] = useState('');
  const [items, setItems] = useState<{ description: string; hsCode: string }[]>([]);
  async function match() {
    setInfo('Searching…');
    setItems([]);
    try {
      const { suggestions } = await api.suggest(product.name);
      setItems(suggestions);
      setInfo(
        suggestions.length
          ? 'Possible headings from WCO HS 2022. Confirm the Nigerian tariff line separately.'
          : 'No matching heading. Check the NCS tariff.',
      );
    } catch (e) {
      setInfo(message(e));
    }
  }
  return (
    <div className="stack">
      <div className="pair">
        <Field
          label="HS code (optional)"
          type="text"
          value={product.hs}
          on={(hs) => change({ hs })}
          max={13}
        />
        <button
          type="button"
          className="btn-secondary"
          disabled={product.name.trim().length < 2 || info === 'Searching…'}
          onClick={match}
        >
          Find a heading
        </button>
      </div>
      {info && (
        <p className="hint" role="status">
          {info}
        </p>
      )}
      {items.map((p) => (
        <button
          key={p.hsCode}
          type="button"
          className="text"
          onClick={() => {
            change({ hs: p.hsCode });
            setItems([]);
            setInfo('Confirm the full tariff line and duty with your agent.');
          }}
        >
          {p.hsCode} · {p.description}
        </button>
      ))}
    </div>
  );
}
export function DealCheckForm({ o, set, done }: { done: () => void } & Editor) {
  const [attempt, setAttempt] = useState(false);
  const { result: r, error } = estimate(o);
  const measured = o.basis === 'kg' || o.basis === 'cbm';
  const itemised = o.cover === 'itemised';
  function product(i: number, patch: Partial<Product>) {
    set({
      products: o.products.map((p, j) => (j === i ? { ...p, ...patch } : p)),
      reviewed: false,
    });
  }
  const exposed = (c: string) =>
    o.currency === c || (o.freightCurrency === c && (+o.freight > 0 || +o.insurance > 0));
  function field(k: keyof Order, label: string, required = false, step = 'any', placeholder = '0') {
    return (
      <Field
        label={label}
        value={String(o[k])}
        on={(s) =>
          set({
            [k]: s,
            ...(k === 'daily' && !+s
              ? { whatIf: o.whatIf.map((r) => ({ ...r, days: '' })) as Order['whatIf'] }
              : {}),
          })
        }
        required={required}
        step={step}
        placeholder={placeholder}
      />
    );
  }
  return (
    <form
      className="layout"
      onSubmit={(e) => {
        e.preventDefault();
        setAttempt(true);
        if (r) done();
      }}
    >
      <div className="stack">
        <section className="panel stack">
          <h2>
            <Package />
            What are you buying?
          </h2>
          <div className="pair">
            <Choice
              label="Supplier currency"
              value={o.currency}
              options={currencies}
              on={(currency) =>
                set({
                  currency,
                  paidFx: '',
                  deposit: '',
                  products: o.products.map((p) => ({ ...p, price: '' })),
                  whatIf: o.whatIf.map((r) => ({ ...r, fx: '', freightFx: '' })) as Order['whatIf'],
                })
              }
            />
            <Choice
              label="Supplier price is for"
              options={{ each: 'One item', total: 'Each product line in full' }}
              value={o.priceMode}
              on={(priceMode) => set({ priceMode })}
            />
          </div>
          {o.products.map((p, i) => (
            <div className="group stack" key={i}>
              <div className="row">
                <b>Product {i + 1}</b>
                {o.products.length > 1 && (
                  <button
                    type="button"
                    onClick={() =>
                      set({ products: o.products.filter((_, j) => i !== j), reviewed: false })
                    }
                  >
                    <Trash2 />
                    Remove
                  </button>
                )}
              </div>
              <Field
                label="Product name"
                value={p.name}
                on={(name) => product(i, { name, hs: '', duty: '', levy: '', extraTax: '' })}
                placeholder="e.g. USB chargers"
                type="text"
                required
              />
              <div className="fields">
                <Field
                  label="Quantity"
                  value={p.qty}
                  on={(qty) => product(i, { qty })}
                  step="1"
                  min="1"
                  required
                />
                <Field
                  label={
                    (o.priceMode === 'each' ? 'Price each (' : 'Line total (') + o.currency + ')'
                  }
                  value={p.price}
                  on={(price) => product(i, { price })}
                  min="0.000001"
                  required
                />
                <Field
                  label="Sell each (₦)"
                  value={p.sell}
                  on={(sell) => product(i, { sell })}
                  placeholder="Optional"
                />
              </div>
              <details open={p.hs !== '' || undefined}>
                {' '}
                <summary>Product code (HS){p.hs ? ' · ' + p.hs : ''}</summary>
                <Match key={p.name} product={p} change={(a) => product(i, a)} />
                <small>
                  Search sends this product name to RawCost. <Link url={cet}>Check NCS tariff</Link>
                </small>
              </details>
            </div>
          ))}
          {o.products.length < 40 && (
            <button
              className="text"
              type="button"
              onClick={() => set({ products: [...o.products, newProduct()], reviewed: false })}
            >
              <Plus />
              Add another product
            </button>
          )}
        </section>
        <section className="panel stack">
          <h2>
            <Ship />
            Shipping & clearance
          </h2>
          <details>
            <summary>What to check before ordering</summary>
            <p className="hint">
              Check the full tariff code and{' '}
              <Link url="https://cet.customs.gov.ng/import-prohibition">restricted goods</Link>. Ask
              about <Link url="https://son.gov.ng/soncapservice/">SONCAP certification</Link> and
              other permits before dispatch. Review{' '}
              <Link url="https://fmino.gov.ng/nigeria-customs-service-implements-2026-fiscal-policy-measures-and-tariff-amendments/">
                2026 tariff changes
              </Link>{' '}
              with your agent. This calculator does not verify permission to import.
            </p>
            <p className="hint">
              Use your declaration’s rate for duty. Confirm all charges with your terminal and
              carrier. For entries from 1 January 2027, recheck the{' '}
              <Link url="https://www.finance.gov.ng/post?slug=FEDERAL+GOVERNMENT+APPROVES">
                new import VAT schedule
              </Link>
              .
            </p>
          </details>
          <div className="pair">
            <Choice
              label="Shipping method"
              value={o.mode}
              options={modes}
              on={(mode) =>
                set({
                  mode,
                  port:
                    mode === 'AIR_CARGO' ? 'MMIA_AIR' : o.port === 'MMIA_AIR' ? 'APAPA' : o.port,
                  basis: 'flat',
                  freight: '',
                  containers: '1',
                })
              }
            />
            <Choice
              label="Arrival"
              value={o.port}
              options={
                o.mode === 'AIR_CARGO'
                  ? { MMIA_AIR: 'Lagos · MMIA' }
                  : {
                      APAPA: PORT_LABELS.APAPA,
                      TINCAN: PORT_LABELS.TINCAN,
                      LEKKI: PORT_LABELS.LEKKI,
                    }
              }
              on={(port) => set({ port })}
            />
          </div>
          <div className="pair">
            <Choice
              label="Freight currency"
              options={currencies}
              value={o.freightCurrency}
              on={(freightCurrency) =>
                set({
                  freightCurrency,
                  freight: '',
                  insurance: '',
                  whatIf: o.whatIf.map((r) => ({ ...r, freightFx: '' })) as Order['whatIf'],
                })
              }
            />
            <Choice
              label="How are you charged?"
              value={o.basis}
              options={
                o.mode.startsWith('FCL')
                  ? bases
                  : { flat: bases.flat, kg: bases.kg, cbm: bases.cbm }
              }
              on={(basis) =>
                set({
                  basis,
                  containers: '1',
                  freight: '',
                  products: o.products.map((p) => ({ ...p, measure: '' })),
                })
              }
            />
          </div>
          {measured &&
            o.products.map((p, i) => (
              <Field
                key={i}
                required
                min="0.000001"
                label={
                  (p.name || 'Product ' + (i + 1)) + ' · total billable ' + o.basis.toUpperCase()
                }
                value={p.measure}
                on={(measure) => product(i, { measure })}
              />
            ))}
          {o.basis === 'container' && field('containers', 'Number of containers', true, '1')}
          {field(
            'freight',
            bases[o.basis] + ' · freight (' + o.freightCurrency + ')',
            true,
            'any',
            itemised ? 'Use separate freight, even if zero' : 'Enter 0 if in the goods price',
          )}
          <Choice
            required
            label="How is customs paid?"
            value={o.cover}
            options={{
              '': 'Choose what your quote covers',
              included: 'All-inclusive freight · customs included',
              quoted: 'Separate customs bill or quote',
              itemised: 'Estimate from duty and tax rates',
            }}
            on={(cover) =>
              set({
                cover,
                quote: '',
                ...(cover === 'included'
                  ? {
                      local: '',
                      insurance: '',
                      whatIf: o.whatIf.map((r) => ({ ...r, local: '' })) as Order['whatIf'],
                    }
                  : {}),
              })
            }
          />
          {o.cover === 'included' ? (
            <p className="hint">
              Freight includes customs, insurance and handling. Add only uncovered costs below.
            </p>
          ) : (
            <>
              <div className="pair">
                {field('insurance', 'Extra insurance (' + o.freightCurrency + ')')}
                {field('local', 'Port & delivery (₦)')}
              </div>
              {o.cover === 'quoted' && field('quote', 'Customs including levies and VAT (₦)', true)}
              {itemised && (
                <>
                  <p>
                    Use goods prices before freight and insurance (FOB). Confirm classifications,
                    exemptions, permits and restrictions with your agent.{' '}
                    <Link url={cet}>NCS tariff</Link> ·{' '}
                    <Link url={dutyTool}>Official duty tool</Link>
                  </p>
                  {o.products.map((p, i) => (
                    <div className="group stack" key={i}>
                      <b>
                        {p.name || 'Product ' + (i + 1)} · {p.hs || 'No HS code'}
                      </b>
                      <div className="pair">
                        <Field
                          label="Duty (% of CIF)"
                          required
                          value={p.duty}
                          on={(duty) => product(i, { duty })}
                        />
                        <Field
                          label="VAT (%)"
                          required
                          value={p.vat}
                          placeholder="7.5 if standard"
                          on={(vat) => product(i, { vat })}
                        />
                        <Field
                          label="Extra levy (% of CIF)"
                          value={p.levy}
                          placeholder="0"
                          on={(levy) => product(i, { levy })}
                        />
                        <Field
                          label="Other pre-VAT taxes (₦)"
                          value={p.extraTax}
                          placeholder="0"
                          on={(extraTax) => product(i, { extraTax })}
                        />
                      </div>
                    </div>
                  ))}
                  <div className="fields">
                    {field('surcharge', 'Surcharge (% duty)', true, 'any', 'Confirm')}
                    {field('etls', 'ETLS (% CIF)', true, 'any', 'Confirm')}
                    {field('fob', 'FOB fee (%)', true, 'any', 'Confirm')}
                  </div>
                  <p className="hint">
                    CIF adds freight and insurance to goods. ETLS is the regional levy. Use one
                    applicable FOB fee only.{' '}
                    <Link url="https://fmino.gov.ng/nigeria-customs-service-engages-stakeholders-suspends-implementation-of-4-fob-charge/">
                      Check the 4% suspension notice
                    </Link>{' '}
                    and confirm the latest position. Check the current assessment before entering
                    any rate, including zero.{' '}
                    <Link url={act}>Standard VAT is 7.5% under section 148</Link>. VAT here applies
                    to CIF plus the charges above. For complex valuations use a separate bill.
                  </p>
                </>
              )}
            </>
          )}
        </section>
        <section className="panel stack">
          <h2>
            <Coins />
            Exchange rates & deposit
          </h2>
          <p className="hint">
            Manual rates in naira per unit. No live feed. Confirm what you pay with your bank or
            supplier.
            {itemised && (
              <>
                {' '}
                Use your assessment for Customs. <Link url={ncs}>See NCS reference rates</Link>
              </>
            )}
          </p>
          {exposed('USD') && (
            <div className="pair">
              {field('usd', 'Purchase (₦ per USD)', false, 'any', 'Rate for unpaid USD')}
              {itemised &&
                field('customsUsd', 'Customs (₦ per USD)', false, 'any', 'Assessment rate')}
            </div>
          )}
          {exposed('CNY') && (
            <div className="pair">
              {field('cny', 'Purchase (₦ per CNY)', false, 'any', 'Rate for unpaid CNY')}
              {itemised &&
                field('customsCny', 'Customs (₦ per CNY)', false, 'any', 'Assessment rate')}
            </div>
          )}
          <div className="pair">
            <Field
              type="date"
              label="Quote date"
              value={o.rateDate}
              limit={today()}
              on={(rateDate) => set({ rateDate })}
              required
            />
            <Field
              label="Rate source (optional)"
              type="text"
              value={o.source}
              on={(source) => set({ source })}
              placeholder="Bank or agent"
              max={180}
            />
          </div>
          <div className="pair">
            <Choice
              label="Supplier deposit"
              value={o.depositMode}
              options={{ amount: o.currency + ' paid', percent: '% of goods' }}
              on={(depositMode) => set({ depositMode, deposit: '' })}
            />
            {field(
              'deposit',
              'Already paid (' + (o.depositMode === 'amount' ? o.currency : '%') + ')',
            )}
          </div>
          {+o.deposit > 0 &&
            o.currency !== 'NGN' &&
            field(
              'paidFx',
              'Deposit rate (₦ per ' + o.currency + ')',
              true,
              'any',
              'Actual rate paid',
            )}
        </section>
        <section className="panel stack">
          <h2>
            <ReceiptText />
            Extra costs & margin
          </h2>
          <p className="hint">
            Add uncovered costs only, such as agent fees or local delivery. Blank extras count as
            zero.
          </p>
          {o.expenses.map((e, i) => (
            <div key={i} className="expense">
              <Field
                type="text"
                required
                label="Expense"
                value={e.name}
                on={(name) =>
                  set({ expenses: o.expenses.map((v, j) => (i === j ? { ...v, name } : v)) })
                }
              />
              <Field
                required
                min="0.01"
                label="Amount (₦)"
                value={e.cost}
                on={(cost) =>
                  set({ expenses: o.expenses.map((v, j) => (i === j ? { ...v, cost } : v)) })
                }
              />
              <button
                type="button"
                aria-label="Remove expense"
                onClick={() => set({ expenses: o.expenses.filter((_, j) => i !== j) })}
              >
                <Trash2 />
              </button>
            </div>
          ))}
          {o.expenses.length < 30 && (
            <button
              className="text"
              type="button"
              onClick={() => set({ expenses: [...o.expenses, { name: '', cost: '' }] })}
            >
              <Plus />
              Add expense
            </button>
          )}
          <details open={!!(+o.days || +o.daily) || undefined}>
            <summary>Port delay & storage</summary>
            <div className="fields">
              {field('days', 'Days at port', false, '1')}
              {field('free', 'Free days', false, '1')}
              {field('daily', 'Daily fee (₦)')}
            </div>
            <p className="hint">
              Flat fee for days beyond free time. For <Link url={carrier}>tiered tariffs</Link>,
              enter the exact bill as an expense instead.
            </p>
          </details>
          {field('target', 'Target profit margin (%)', true)}
          <small>Set your own goal. The initial 15% is illustrative.</small>
        </section>
      </div>
      <aside className="panel stack sticky">
        <h2>Your estimate</h2>
        {r ? (
          <>
            <Totals r={r} />
            <small>
              Goods {o.currency} {num(r.invoice, 6)} · Supplier balance {o.currency}{' '}
              {num(r.balance, 6)} · Shipping & insurance {o.freightCurrency} {num(r.shipping, 6)}
            </small>
          </>
        ) : (
          <p>
            Enter your products, shipping, customs and rates to see the cost. Add selling prices for
            profit.
          </p>
        )}
        {!r && attempt && (
          <p role="alert" className="notice">
            {error}
          </p>
        )}
        <button className="btn-primary">
          Calculate costs <ArrowRight />
        </button>
        <small>For planning only. Confirm the amounts before paying.</small>
      </aside>
    </form>
  );
}
