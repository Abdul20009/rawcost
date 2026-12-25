import { useState } from 'react';
import { Download, Copy, MessageCircle } from 'lucide-react';
import { Field, type Editor } from './Fields.tsx';
import { quote } from '../lib/quote.ts';
import { message } from '../lib/api.ts';

export function AgentView({ o, set, sample }: { sample: boolean } & Editor) {
  const [logo, setLogo] = useState(''),
    [info, notify] = useState('');
  const q = quote(o, sample);
  async function pdf() {
    try {
      notify('Preparing…');
      const { buildPdf } = await import('../lib/pdfQuote.ts');
      buildPdf(q, logo).save(sample ? 'sample-rawcost.pdf' : 'rawcost-estimate.pdf');
      notify('PDF created.');
    } catch (e) {
      notify(message(e));
    }
  }
  async function addLogo(file: File) {
    try {
      if (!['image/png', 'image/jpeg'].includes(file.type) || file.size > 500000)
        throw Error('Choose a PNG or JPEG under 500 KB.');
      const img = await createImageBitmap(file);
      const canvas = document.createElement('canvas');
      canvas.width = canvas.height = 160;
      const scale = 160 / Math.max(img.width, img.height);
      canvas
        .getContext('2d')!
        .drawImage(
          img,
          (160 - img.width * scale) / 2,
          (160 - img.height * scale) / 2,
          img.width * scale,
          img.height * scale,
        );
      img.close();
      setLogo(canvas.toDataURL());
      notify('');
    } catch (e) {
      notify(message(e));
    }
  }
  const phone = o.phone.replace(/[ ()+-]/g, '').replace(/^0/, '234');
  const valid = !o.phone || /^[1-9]\d{7,14}$/.test(phone);
  const long = encodeURIComponent(q.text).length > 3500;
  return (
    <div className="layout">
      <div className="panel stack">
        <h2>Quote details</h2>
        <p>
          The client sees estimated costs, rates and the notes below. Selling prices, profit and
          private tracking details stay out of the quote.
        </p>
        <div className="pair">
          <Field
            label="Client name"
            type="text"
            value={o.client}
            on={(client) => set({ client })}
          />
          <Field
            label="WhatsApp (optional)"
            type="tel"
            value={o.phone}
            on={(phone) => set({ phone })}
            max={35}
          />
        </div>
        <Field
          label="Business name"
          type="text"
          max={90}
          value={o.agency}
          on={(agency) => set({ agency })}
        />
        <div className="pair">
          <Field
            label="Business contact"
            type="text"
            max={150}
            value={o.contact}
            on={(contact) => set({ contact })}
          />
          <Field
            label="Licence number"
            type="text"
            max={50}
            value={o.license}
            on={(license) => set({ license })}
          />
        </div>
        <Field
          label="Address"
          type="text"
          max={150}
          value={o.address}
          on={(address) => set({ address })}
        />
        <label>
          Client notes
          <textarea
            className="field-input"
            maxLength={600}
            value={o.notes}
            onChange={(e) => set({ notes: e.target.value })}
          />
        </label>
        <label>
          Logo for this PDF only
          <input
            type="file"
            accept="image/png,image/jpeg"
            onChange={(e) => {
              const f = e.target.files?.[0];
              if (f) void addLogo(f);
              e.target.value = '';
            }}
          />
        </label>
        {logo && (
          <button onClick={() => setLogo('')}>
            <img width="50" src={logo} alt="Logo" />
            Remove logo
          </button>
        )}
        <label className="check">
          <input
            type="checkbox"
            checked={o.reviewed}
            disabled={o.products.some((p) => !p.hs)}
            onChange={(e) => set({ reviewed: e.target.checked })}
          />
          I checked all HS codes with my agent
        </label>
        <small>
          Enter or change codes under Products in the calculator. This review is a private checklist
          item.
        </small>
      </div>
      <div className="panel stack">
        <h2>Sharing preview</h2>
        <div className="pre">{q.text}</div>
        <button className="btn-primary" disabled={info === 'Preparing…'} onClick={pdf}>
          <Download />
          Download PDF
        </button>
        <button
          className="btn-secondary"
          onClick={() =>
            navigator.clipboard?.writeText(q.text).then(
              () => notify('Quote copied.'),
              () => notify('Select and copy the preview manually.'),
            ) ?? notify('Select the preview and copy manually.')
          }
        >
          <Copy />
          Copy quote
        </button>
        {valid && !long ? (
          <a
            className="btn-secondary"
            rel="noreferrer"
            target="_blank"
            href={'https://wa.me/' + phone + '?text=' + encodeURIComponent(q.text)}
          >
            <MessageCircle />
            Open WhatsApp draft
          </a>
        ) : (
          <p>
            {long
              ? 'For a long quote, attach the PDF in WhatsApp.'
              : 'Use a Nigerian mobile number or international format.'}
          </p>
        )}
        <small>Opening WhatsApp sends this preview to WhatsApp. Review it before sending.</small>
        <p role="status">{info}</p>
      </div>
    </div>
  );
}
