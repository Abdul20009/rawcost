import { useState } from 'react';
import { actualKeys, actualLabels, type Actual } from '../lib/order.ts';
import { calculate, reconcile } from '../lib/calculator.ts';
import { Field, type Editor, ngn, pct } from './Fields.tsx';
import { DocumentReader } from './DocumentReader.tsx';
import type { Session } from '../lib/api.ts';

export function CloseOutView({
  o,
  set,
  session,
  finish,
  pending,
}: { pending: (v: boolean) => void; session: Session; finish: (a: Actual) => void } & Editor) {
  const [a, draft] = useState<Actual>(
    o.actual ?? {
      goods: '',
      shipping: '',
      customs: '',
      local: '',
      delay: '',
      other: '',
      sales: '',
      days: '',
      notes: '',
    },
  );
  function update(next: Actual) {
    draft(next);
    pending(true);
  }
  const ready = actualKeys.every((k) => /^\d{1,12}(\.\d{1,2})?$/.test(a[k]));
  const b = calculate(o).base,
    final = ready ? reconcile(a) : null;
  return (
    <div className="layout">
      <form
        className="panel stack"
        onSubmit={(e) => {
          e.preventDefault();
          if (final) finish(a);
        }}
      >
        <h2>Final receipts & sales</h2>
        <p>
          Enter actual naira totals, including money already paid. Use zero for charges included
          elsewhere. Enter final sales after all stock has sold or been written off.
        </p>
        <DocumentReader session={session} o={o} bill />
        <div className="pair">
          {actualKeys.map((k) => (
            <Field
              key={k}
              required
              label={actualLabels[k] + ' (₦)'}
              step="0.01"
              limit="999999999999"
              value={a[k]}
              on={(v) => update({ ...a, [k]: v })}
            />
          ))}
          <Field
            label="Days to clear (optional)"
            value={a.days}
            step="1"
            limit="9999999"
            on={(days) => update({ ...a, days })}
          />
        </div>
        <label>
          Notes
          <textarea
            className="field-input"
            maxLength={800}
            value={a.notes}
            onChange={(e) => update({ ...a, notes: e.target.value })}
          />
        </label>
        <button className="btn-primary">
          {o.actual ? 'Update' : 'Apply'} final bill & close order
        </button>
        {o.actual && (
          <button
            type="button"
            className="btn-secondary"
            onClick={() => {
              if (window.confirm('Reopen and clear these final figures from the order?')) {
                pending(false);
                set({ actual: null, status: 'Delivered' });
              }
            }}
          >
            Reopen order
          </button>
        )}
        <small>
          Applying a final bill freezes the estimate and stops reminders when saved. Save the order
          to keep your changes.
        </small>
      </form>
      <div className="panel stack sticky">
        <h2>Estimate vs actual</h2>
        <div className="compare">
          <b>Item</b>
          <b>Estimate</b>
          <b>Actual</b>
        </div>
        {([...actualKeys, 'cost', 'profit', 'margin'] as const).map((k) => (
          <div className="compare" key={k}>
            <span>
              {k === 'cost'
                ? 'Landed cost'
                : k === 'profit'
                  ? 'Profit'
                  : k === 'margin'
                    ? 'Margin'
                    : actualLabels[k]}
            </span>
            <span>{k === 'margin' ? pct(b[k]) : ngn(b[k])}</span>
            <b>{final ? (k === 'margin' ? pct(final[k]) : ngn(final[k])) : '—'}</b>
          </div>
        ))}
        {final ? (
          <div className="summary">
            Cost change {ngn(final.cost.minus(b.cost))}
            {b.profit && <> · Profit change {ngn(final.profit.minus(b.profit))}</>}
            {b.lines.length === 1 && (
              <div>Actual cost per item {ngn(final.cost.div(o.products[0].qty))}</div>
            )}
          </div>
        ) : (
          <small>Fill in every amount to compare totals. Blank means unknown.</small>
        )}
      </div>
    </div>
  );
}
