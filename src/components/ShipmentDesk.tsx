import { useState } from 'react';
import { documents, statuses, today, trackingTerms, type Saved } from '../lib/order.ts';
import { type Session, message, request } from '../lib/api.ts';
import { type Editor, Choice, Field, ngn } from './Fields.tsx';
import { DocumentReader } from './DocumentReader.tsx';
import { PORT_LABELS } from '../lib/format.ts';
export function ShipmentDesk({
  o,
  set,
  session,
  saved,
}: { session: Session; saved: Saved | null } & Editor) {
  const [info, notify] = useState('');
  const elapsed = o.arrival
    ? Math.floor((Date.parse(today()) - Date.parse(o.arrival)) / 86400000)
    : 0;
  const { free, daily } = trackingTerms(o);
  const days = elapsed - Number(free);
  async function remind() {
    notify('Sending…');
    try {
      const r = await request<{ status: string }>(
        'orders/' + saved!.id + '/remind',
        'POST',
        {},
        session.id,
      );
      notify(
        r.status === 'SENT'
          ? 'Accepted by the reminder service. Delivery is unconfirmed.'
          : 'Service could not send this reminder.',
      );
    } catch (e) {
      notify(message(e));
    }
  }
  return (
    <div className="layout">
      <div className="panel stack">
        <h2>Shipment progress</h2>
        <p>Update this log yourself. RawCost does not receive carrier updates.</p>
        <fieldset className="stack" disabled={!!o.actual}>
          <Choice
            label="Current status"
            value={o.status}
            options={Object.fromEntries(
              statuses.filter((s) => s !== 'Closed' || o.actual).map((s) => [s, s]),
            )}
            on={(status) =>
              set({
                status,
                ...(status === 'Delivered' || status === 'Estimate'
                  ? { reminder: '', recipient: '' }
                  : {}),
              })
            }
          />
          <Field
            type="text"
            label="Tracking or container number"
            value={o.tracking}
            on={(tracking) => set({ tracking })}
          />
          <Field
            type="date"
            label={o.status === 'In transit' ? 'Expected arrival' : 'Arrival date'}
            value={o.arrival}
            on={(arrival) => set({ arrival })}
            limit={o.status === 'At port' ? today() : undefined}
          />
          <div className="pair">
            <Field
              label="Free days"
              step="1"
              value={o.trackingFree}
              placeholder={o.free || 'Confirm'}
              on={(trackingFree) => set({ trackingFree })}
            />
            <Field
              label="Daily charge (₦)"
              value={o.trackingDaily}
              placeholder={o.daily || 'Unknown'}
              on={(trackingDaily) => set({ trackingDaily })}
            />
          </div>
          <small>
            Blank tracking terms use the planned values. Changes here leave the estimate intact.
            Counts elapsed Lagos calendar days from arrival (day zero). The estimate uses the
            planned days in your cost inputs. Check the carrier’s billing convention.
          </small>
          {(session.reminders || o.reminder) &&
            (o.status === 'In transit' || o.status === 'At port') && (
              <>
                <Choice
                  label="Daily alerts for approved contacts"
                  options={{ '': 'Off', WHATSAPP: 'WhatsApp', EMAIL: 'Email' }}
                  value={o.reminder}
                  on={(reminder) => set({ reminder, recipient: '' })}
                />
                {o.reminder && (
                  <>
                    <Field
                      label="Consenting recipient"
                      type="text"
                      value={o.recipient}
                      on={(recipient) => set({ recipient })}
                    />
                    <button
                      className="btn-secondary"
                      onClick={remind}
                      disabled={!saved || info === 'Sending…'}
                    >
                      Send saved status
                    </button>
                    <small>
                      {info ||
                        'Save changes first. The service receives the order title and status.'}
                    </small>
                  </>
                )}
              </>
            )}
        </fieldset>
        <h2>Document checklist</h2>
        <p>Mark only the documents required for this order. Files are not archived.</p>
        {o.docs.map((doc, i) => {
          const update = (patch: Partial<typeof doc>) =>
            set({ docs: o.docs.map((v, j) => (i === j ? { ...v, ...patch } : v)) });
          return (
            <div className="pair" key={i}>
              <Choice
                label={documents[i]}
                value={doc.state}
                options={{
                  'Not needed': 'Not needed',
                  Missing: 'Missing',
                  Received: 'Received',
                  Checked: 'Checked',
                  Mismatch: 'Mismatch',
                }}
                on={(state) => update({ state })}
              />
              <Field
                type="text"
                label="Note"
                max={300}
                value={doc.note}
                on={(note) => update({ note })}
              />
            </div>
          );
        })}
        <DocumentReader session={session} o={o} />
      </div>
      <aside className="panel stack sticky">
        <h2>{PORT_LABELS[o.port]}</h2>
        <b>{o.status}</b>
        {o.status === 'At port' && (
          <div className="notice">
            {!o.arrival || elapsed < 0 || !free
              ? 'Enter the arrival date and free days.'
              : days > 0
                ? days +
                  ' days beyond free time · ' +
                  (daily ? ngn(days * +daily) + ' estimated' : 'Daily charge unknown')
                : days === 0
                  ? 'Free time ends today.'
                  : -days + ' free days remaining.'}
          </div>
        )}
        <p>
          {o.docs.filter((d) => d.state === 'Missing' || d.state === 'Mismatch').length} checklist
          items need attention.
        </p>
        {o.actual && (
          <small>
            The final bill closed this order. Reopen it under Final bill to change tracking.
          </small>
        )}
      </aside>
    </div>
  );
}
