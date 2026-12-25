import { useState } from 'react';
import { api, message, type Session } from '../lib/api.ts';
import type { DocumentExtractResponse } from '../lib/types.ts';
import type { Order } from '../lib/order.ts';
export function DocumentReader({
  session,
  o,
  bill = false,
}: {
  session: Session;
  o: Order;
  bill?: boolean;
}) {
  const [reading, setReading] = useState(false),
    [error, setError] = useState(''),
    [result, setResult] = useState<DocumentExtractResponse>();
  if (!session.id) return null;
  async function read(file: File) {
    setResult(undefined);
    setError('');
    setReading(true);
    try {
      if (file.size > 6 * 1024 * 1024) throw Error('Choose a file smaller than 6 MB.');
      const base64Data = await new Promise<string>((resolve, reject) => {
        const reader = new FileReader();
        reader.onload = () => resolve(String(reader.result).split(',')[1]);
        reader.onerror = () => reject(Error('Could not read this file.'));
        reader.readAsDataURL(file);
      });
      const mimeType = file.type || (/\.csv$/i.test(file.name) ? 'text/csv' : 'text/plain');
      const ai = !mimeType.startsWith('text/');
      if (ai && !session.ai) throw Error('Choose a text file or CSV.');
      const data = await api.extract(session.id!, {
        mode: bill ? 'CLOSE_OUT_BILL' : 'SHIPMENT_DOC',
        base64Data,
        mimeType,
        fileName: file.name,
        ai,
      });
      setResult(data);
    } catch (e) {
      setError(message(e));
    } finally {
      setReading(false);
    }
  }
  const d = result?.shipmentDocFields,
    a = result?.closeOutBillFields;
  const entries = d
    ? {
        Reference: d.referenceNumber,
        Quantity: d.quantity,
        'HS code': d.hsCode,
        'FOB (USD)': d.fobUsd,
        'Freight (USD)': d.freightUsd,
        'Insurance (USD)': d.insuranceUsd,
        'Arrival date': d.arrivalDate,
      }
    : a
      ? {
          'Customs (₦)': a.actualCustomsNgn,
          'Port & delivery (₦)': a.actualPortTruckingNgn,
          'Delay (₦)': a.actualDemurrageNgn,
          Days: a.actualClearingDays,
        }
      : {};
  return (
    <details>
      <summary>Read a {bill ? 'bill' : 'document'} for comparison</summary>
      <div className="stack">
        <p>
          Only upload documents you have permission to share. RawCost processes TXT and CSV without
          storing the file.{' '}
          {session.ai ? 'Choosing a PDF or image sends the file to Google Gemini.' : ''} Check
          extracted figures before entering them manually. {bill ? '' : 'Only use USD invoices.'}
        </p>
        <input
          aria-label="Select document"
          disabled={reading}
          type="file"
          accept={session.ai ? '.txt,.csv,.pdf,.png,.jpg,.jpeg,.webp' : '.txt,.csv'}
          onChange={(e) => {
            const file = e.target.files?.[0];
            if (file) void read(file);
            e.target.value = '';
          }}
        />
        {reading && <p>Reading…</p>}
        {error && <p role="alert">{error}</p>}
        {result && (
          <>
            <p>
              {result.engine === 'GEMINI_ASSIST' ? 'Gemini' : 'Basic text reader'} ·{' '}
              {result.warnings.join(' ')}
            </p>
            {Object.entries(entries)
              .filter(([, v]) => v != null)
              .map(([k, v]) => (
                <div key={k}>
                  {k} · {String(v)}
                </div>
              ))}
            {d &&
            o.products.length === 1 &&
            ((d.quantity && d.quantity !== +o.products[0].qty) ||
              (d.hsCode &&
                o.products[0].hs &&
                d.hsCode.replaceAll('.', '') !== o.products[0].hs.replaceAll('.', ''))) ? (
              <p className="notice">Check the quantity or HS code against this order.</p>
            ) : null}
          </>
        )}
      </div>
    </details>
  );
}
