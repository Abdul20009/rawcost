import { useState } from 'react';
import { api, request, message, count } from '../lib/api.ts';
import { Modal } from './Fields.tsx';

export function Account({
  close,
  connected,
}: {
  close: () => void;
  connected: (id: string) => void;
}) {
  const [key, setKey] = useState(''),
    [created, setCreated] = useState<{ id: string; key: string }>(),
    [info, notify] = useState(''),
    [busy, working] = useState(false);
  async function login(register = false) {
    working(true);
    notify('');
    try {
      const r = await api.login(register ? undefined : key.trim());
      if (r.key) setCreated({ id: r.id, key: r.key });
      else connected(r.id);
    } catch (e) {
      notify(message(e));
    } finally {
      working(false);
    }
  }
  return (
    <Modal
      title={created ? 'Keep your sign-in key' : 'Your private orders'}
      close={() => {
        if (!busy) {
          if (created) {
            if (confirm('Have you saved the key? It cannot be recovered.')) connected(created.id);
          } else close();
        }
      }}
    >
      {created ? (
        <>
          <p>
            Store this key in a password manager. Anyone with it can open your orders. There is no
            email reset or recovery.
          </p>
          <code>{created.key}</code>
          <button
            className="btn-secondary"
            onClick={async () => {
              try {
                await navigator.clipboard.writeText(created.key);
                notify('Copied. Store it securely.');
              } catch {
                notify('Select and copy the key manually.');
              }
            }}
          >
            Copy private key
          </button>
          <button className="btn-primary" onClick={() => connected(created.id)}>
            I saved my key
          </button>
        </>
      ) : (
        <>
          <p>
            Create a free account to save and track orders. We issue a private key instead of
            collecting your name or email. Keep it safe to sign in again.
          </p>
          <button disabled={busy} className="btn-primary" onClick={() => login(true)}>
            Create free account
          </button>
          <form
            className="group stack"
            onSubmit={(e) => {
              e.preventDefault();
              void login();
            }}
          >
            <label>
              Already have a key?
              <input
                className="field-input"
                value={key}
                onChange={(e) => setKey(e.target.value)}
                required
                type="password"
                autoComplete="current-password"
                placeholder="Paste your private key"
              />
            </label>
            <button className="btn-secondary" disabled={busy || !key.trim()}>
              Sign in with key
            </button>
          </form>
        </>
      )}
      <p role="status">{busy ? 'Connecting…' : info}</p>
    </Modal>
  );
}
export function Feedback({ close, calc }: { close: () => void; calc: boolean }) {
  const [category, choose] = useState(calc ? 'Calculation' : 'Suggestion'),
    [body, edit] = useState(''),
    [busy, working] = useState(false),
    [info, notify] = useState('');
  const [consent, toggle] = useState(() => {
    try {
      return localStorage.getItem('rc.stats') === 'yes';
    } catch {
      return false;
    }
  });
  async function submit() {
    working(true);
    try {
      await request('feedback', 'POST', { category, message: body });
      notify('Thank you. Report received.');
      edit('');
    } catch (e) {
      notify(message(e));
    } finally {
      working(false);
    }
  }
  return (
    <Modal title="Help improve RawCost" close={close}>
      <form
        className="stack"
        onSubmit={(e) => {
          e.preventDefault();
          void submit();
        }}
      >
        <label>
          Topic
          <select className="field-input" value={category} onChange={(e) => choose(e.target.value)}>
            <option>Calculation</option>
            <option>Bug</option>
            <option>Suggestion</option>
          </select>
        </label>
        <label>
          {category === 'Calculation'
            ? 'What did you enter, expect and get?'
            : 'What happened or could work better?'}
          <textarea
            className="field-input"
            required
            minLength={5}
            maxLength={1200}
            value={body}
            onChange={(e) => edit(e.target.value)}
          />
        </label>
        <small>
          Use made-up amounts to illustrate problems. Leave out keys, names and contact details.
          Only your topic and message go into the feedback table.
        </small>
        <button className="btn-primary" disabled={busy}>
          {busy ? 'Sending…' : 'Send feedback'}
        </button>
        <p role="status">{info}</p>
      </form>
      <h3>Privacy on this device</h3>
      <p>
        Calculations stay in this tab until you save or share. Heading search sends only the product
        name. Signing in uses a seven-day session cookie. Saved orders are stored on RawCost’s
        server until deleted. Network abuse controls use short-lived hashed IP buckets. On shared
        devices, sign out when done.
      </p>
      <label className="check">
        <input
          type="checkbox"
          disabled={navigator.doNotTrack === '1'}
          checked={consent && navigator.doNotTrack !== '1'}
          onChange={(e) => {
            try {
              const yes = e.target.checked;
              localStorage.setItem('rc.stats', yes ? 'yes' : 'no');
              toggle(yes);
              if (yes) {
                localStorage.setItem('rc.seen', '1');
                count('visit');
              } else localStorage.removeItem('rc.seen');
            } catch {
              notify('This browser blocks local storage.');
            }
          }}
        />
        Allow anonymous usage counts
      </label>
      <small>
        Optional daily counts of visits, returns, starts, completions, exits and saves. Return
        visits use a local flag. No order details or user IDs in counters. Do Not Track overrides
        this setting.
      </small>
    </Modal>
  );
}
