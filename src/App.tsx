import { useEffect, useState, useRef } from 'react';
import { Copy, Plus, Trash2, Save } from 'lucide-react';
import { AppShell, Home } from './components/AppShell.tsx';
import { Account, Feedback } from './components/Account.tsx';
import { DealCheckForm } from './components/DealCheckForm.tsx';
import { DealCheckResult } from './components/DealCheckResult.tsx';
import { ShipmentDesk } from './components/ShipmentDesk.tsx';
import { CloseOutView } from './components/CloseOutView.tsx';
import { AgentView } from './components/AgentView.tsx';
import { ngn, title } from './components/Fields.tsx';
import { api, message, count, type Session } from './lib/api.ts';
import { blank, sample, duplicate, type Order, type Saved } from './lib/order.ts';
import { estimate, reconcile } from './lib/calculator.ts';

const tabs = ['Inputs', 'Results', 'Tracking', 'Final bill', 'Quote'] as const;
type Page = 'Home' | 'Orders' | (typeof tabs)[number];
const emptySession: Session = { id: null, reminders: false, ai: false };
function fresh(order = blank()): Saved {
  return { id: crypto.randomUUID(), revision: 0, updated: '', order };
}
let visited = false;
export default function App() {
  const [page, show] = useState<Page>('Home'),
    [session, identify] = useState(emptySession);
  const [rows, list] = useState<Saved[]>([]),
    [row, select] = useState(() => fresh()),
    [demo, example] = useState(false);
  const [modal, open] = useState<'account' | 'feedback' | 'report' | null>(null);
  const [busy, working] = useState(false),
    [loading, loadingOrders] = useState(false),
    [issue, warn] = useState(''),
    [notice, notify] = useState('');
  const [offline, disconnected] = useState(false);
  const [dirty, mark] = useState(false);
  const [pendingEdit, setPendingEdit] = useState('');
  const channelRef = useRef<BroadcastChannel | null>(null);
  const mayLeave = () => !pendingEdit || confirm('Discard unapplied ' + pendingEdit + '?');
  const sessionVersion = useRef(0);
  const pending = useRef<'orders' | 'save' | null>(null),
    started = useRef(false),
    epoch = useRef(0);
  const o = row.order,
    owner = session.id;
  const { result, error } = estimate(o);
  function set(patch: Partial<Order>) {
    select({ ...row, order: { ...o, ...patch } });
    mark(true);
    notify('');
    warn('');
  }
  function abandon() {
    if (started.current) {
      count('abandon');
      started.current = false;
    }
  }
  useEffect(() => {
    if (!visited) {
      visited = true;
      try {
        count(localStorage.getItem('rc.seen') ? 'return' : 'visit');
        if (localStorage.getItem('rc.stats') === 'yes') localStorage.setItem('rc.seen', '1');
      } catch {
        /* analytics disabled */
      }
    }
    const id = ++sessionVersion.current;
    api.session().then(
      (s) => {
        if (id === sessionVersion.current) identify(s);
      },
      () => {
        if (id === sessionVersion.current) disconnected(true);
      },
    );
    const channel =
      typeof BroadcastChannel === 'function' ? new BroadcastChannel('rawcost-account') : null;
    channelRef.current = channel;
    if (channel)
      channel.onmessage = () => {
        epoch.current++;
        sessionVersion.current++;
        identify(emptySession);
        select(fresh());
        list([]);
        mark(false);
        setPendingEdit('');
        open(null);
        example(false);
        show('Home');
        warn('Your account changed in another tab. Reload to check the current sign-in.');
      };
    const restore = (e: PageTransitionEvent) => {
      if (e.persisted) location.reload();
    };
    window.addEventListener('pageshow', restore);
    window.addEventListener('pagehide', abandon);
    return () => {
      epoch.current++;
      sessionVersion.current++;
      channel?.close();
      window.removeEventListener('pageshow', restore);
      window.removeEventListener('pagehide', abandon);
    };
  }, []);
  useEffect(() => {
    const leave = (e: BeforeUnloadEvent) => {
      if ((dirty || pendingEdit) && !demo) {
        e.preventDefault();
        e.returnValue = true;
      }
    };
    window.addEventListener('beforeunload', leave);
    return () => window.removeEventListener('beforeunload', leave);
  }, [dirty, demo, pendingEdit]);
  function broadcast() {
    channelRef.current?.postMessage('change');
  }
  function go(next: Page) {
    if (next !== page) setPendingEdit('');
    show(next);
    warn('');
    notify('');
    window.scrollTo(0, 0);
  }
  function discard() {
    return !busy && mayLeave() && (!dirty || demo || confirm('Discard unsaved changes?'));
  }
  function start(s: Saved = fresh(), isDemo = false, view: Page = 'Inputs') {
    if (!discard()) return;
    epoch.current++;
    abandon();
    example(isDemo);
    select(s);
    mark(false);
    go(view);
    if (view === 'Inputs' && !isDemo) {
      started.current = true;
      count('start');
    }
  }
  function auth(action: 'orders' | 'save' | null) {
    pending.current = action;
    open('account');
  }
  async function orders(account = owner) {
    if (!account) {
      auth('orders');
      return;
    }
    if (!discard()) return;
    abandon();
    go('Orders');
    mark(false);
    example(false);
    select(fresh());
    list([]);
    loadingOrders(true);
    const id = ++epoch.current;
    try {
      const data = await api.orders(account);
      if (id === epoch.current) list(data.orders);
    } catch (e) {
      if (id === epoch.current) warn(message(e));
    } finally {
      if (id === epoch.current) loadingOrders(false);
    }
  }
  async function save(account = owner, s = row) {
    if (demo || busy) return;
    const check = estimate(s.order);
    if (!check.result) {
      warn(check.error);
      return;
    }
    if (!account) {
      auth('save');
      return;
    }
    if (started.current) {
      count('complete');
      started.current = false;
    }
    working(true);
    warn('');
    notify('');
    try {
      const version = sessionVersion.current;
      const saved = await api.save(account, s);
      if (version !== sessionVersion.current) return;
      select(saved);
      mark(false);
      notify('Saved to My orders.');
      count('save');
    } catch (e) {
      warn(message(e) + ' Changes are still in this tab.');
    } finally {
      working(false);
    }
  }
  function connected(id: string) {
    if (owner && owner !== id) {
      list([]);
      select(fresh());
      mark(false);
      example(false);
      go('Home');
      pending.current = null;
    }
    epoch.current++;
    sessionVersion.current++;
    identify({ ...session, id });
    open(null);
    broadcast();
    disconnected(false);
    api
      .session()
      .then((s) => identify((prev) => (prev.id === s.id ? s : prev)))
      .catch(() => {});
    if (pending.current === 'orders') void orders(id);
    if (pending.current === 'save') void save(id);
    pending.current = null;
  }
  async function logout() {
    if (!discard()) return;
    working(true);
    try {
      await api.logout();
      sessionVersion.current++;
      epoch.current++;
      abandon();
      broadcast();
      identify(emptySession);
      select(fresh());
      list([]);
      mark(false);
      example(false);
      go('Home');
      notify('Signed out.');
    } catch (e) {
      warn(message(e) + ' Sign-out failed. Retry before leaving this device.');
    } finally {
      working(false);
    }
  }
  async function remove(s: Saved) {
    if (!owner || !confirm('Delete ' + title(s.order) + ' and its final bill permanently?')) return;
    working(true);
    warn('');
    notify('');
    try {
      const version = sessionVersion.current;
      await api.remove(owner, s);
      if (version !== sessionVersion.current) return;
      list(rows.filter((v) => v.id !== s.id));
      notify('Order deleted.');
    } catch (e) {
      warn(message(e));
    } finally {
      working(false);
    }
  }
  const home = () => {
    if (discard()) {
      abandon();
      mark(false);
      select(fresh());
      example(false);
      go('Home');
    }
  };
  const editor = { o, set };
  const workspace = page !== 'Home' && page !== 'Orders';
  return (
    <AppShell
      account={owner}
      home={home}
      calc={() => {
        if (workspace && !o.actual) {
          if (mayLeave()) go('Inputs');
        } else start();
      }}
      orders={() => void orders()}
      login={() => auth(null)}
      logout={logout}
      feedback={() => open('feedback')}
      busy={busy}
    >
      {offline && (
        <div className="notice">
          Account services unavailable. You can still calculate in this tab.{' '}
          <button onClick={() => location.reload()}>Reload</button>
        </div>
      )}
      {issue && (
        <div role="alert" className="notice">
          {issue}{' '}
          {owner && issue.toLowerCase().includes('session') && (
            <button
              onClick={() => {
                if (discard()) auth(null);
              }}
            >
              Sign in again
            </button>
          )}
        </div>
      )}
      {notice && (
        <p className="success" role="status">
          {notice}
        </p>
      )}
      {page === 'Home' && (
        <Home start={() => start()} trySample={() => start(fresh(sample()), true)} />
      )}
      {page === 'Orders' && (
        <div className="stack">
          <div className="row">
            <h1>My orders</h1>
            <button className="btn-primary" onClick={() => start()}>
              <Plus />
              New order
            </button>
          </div>
          <div className="row">
            <small>Private account · {owner?.slice(0, 8)}</small>
            <button onClick={() => orders()}>Refresh</button>
          </div>
          {loading ? (
            <p role="status">Loading saved orders…</p>
          ) : rows.length === 0 && !issue ? (
            <section className="panel stack">
              <h2>No saved orders yet</h2>
              <p>Start a calculation and choose Save order when you’re ready.</p>
            </section>
          ) : (
            rows.map((s) => {
              const b = estimate(s.order).result?.base;
              return (
                <article className="panel row order" key={s.id}>
                  <button className="open" onClick={() => start(s, false, 'Results')}>
                    <b>{title(s.order)}</b>
                    <small>
                      {s.order.status} · Updated {new Date(s.updated).toLocaleDateString('en-NG')} ·{' '}
                      {s.order.actual
                        ? 'Actual ' + ngn(reconcile(s.order.actual).cost)
                        : 'Estimate ' + ngn(b?.cost ?? null)}
                    </small>
                  </button>
                  <div className="actions">
                    <button onClick={() => start(fresh(duplicate(s.order)))}>
                      <Copy />
                      Duplicate
                    </button>
                    <button disabled={busy} className="danger" onClick={() => remove(s)}>
                      <Trash2 />
                      Delete
                    </button>
                  </div>
                </article>
              );
            })
          )}
        </div>
      )}
      {workspace && (
        <>
          <div className="row heading">
            <h1>
              {page === 'Inputs' ? (row.revision ? 'Edit order' : 'Import calculator') : title(o)}
            </h1>
            {demo ? (
              <button className="btn-primary" onClick={() => start()}>
                Start real order
              </button>
            ) : (
              <button
                className="btn-primary"
                disabled={busy || !!pendingEdit || (!dirty && row.revision > 0) || !result}
                onClick={() => save()}
              >
                <Save />
                {busy
                  ? 'Saving…'
                  : row.revision
                    ? dirty
                      ? 'Save changes'
                      : 'Saved'
                    : 'Save order'}
              </button>
            )}
          </div>
          {demo ? (
            <p className="notice">
              Sample only · Illustrative rates and costs. Changes stay separate from your orders.
            </p>
          ) : (
            <p className="hint">
              {dirty ? 'Unsaved changes · ' : ''}
              {row.revision
                ? 'Last saved ' + new Date(row.updated).toLocaleString('en-NG')
                : owner
                  ? 'Save to keep this order.'
                  : 'Guest calculation · Save with a free account.'}
            </p>
          )}
          <div className="tabs">
            {tabs.map((t) => (
              <button
                key={t}
                disabled={
                  (t === 'Inputs' && !!o.actual) ||
                  (!result &&
                    t !== 'Inputs' &&
                    t !== page &&
                    !(t === 'Tracking' && (o.status === 'At port' || o.reminder)))
                }
                aria-current={t === page ? 'page' : undefined}
                onClick={() => {
                  if (t !== page && !mayLeave()) return;
                  if (t === 'Results' && started.current) {
                    count('complete');
                    started.current = false;
                  }
                  go(t);
                }}
              >
                {t}
              </button>
            ))}
          </div>
          {!result && page !== 'Inputs' && (
            <p role="alert" className="notice">
              {error}
            </p>
          )}
          {pendingEdit && <p className="notice">Apply your {pendingEdit} below before saving.</p>}
          <fieldset disabled={busy}>
            {page === 'Inputs' && (
              <DealCheckForm
                {...editor}
                done={() => {
                  if (started.current) {
                    count('complete');
                    started.current = false;
                  }
                  go('Results');
                }}
              />
            )}
            {page === 'Results' && result && (
              <DealCheckResult
                {...editor}
                pending={(v) => setPendingEdit(v ? 'alternatives' : '')}
                edit={() => {
                  if (mayLeave()) go('Inputs');
                }}
                report={() => open('report')}
              />
            )}
            {page === 'Tracking' && (
              <ShipmentDesk
                {...editor}
                session={demo ? emptySession : session}
                saved={dirty || !row.revision ? null : row}
              />
            )}
            {page === 'Final bill' && (
              <CloseOutView
                {...editor}
                pending={(v) => setPendingEdit(v ? 'bill changes' : '')}
                session={demo ? emptySession : session}
                finish={(actual) => {
                  setPendingEdit('');
                  const order: Order = {
                    ...o,
                    actual,
                    status: 'Closed',
                    recipient: '',
                    reminder: '',
                  };
                  set(order);
                  window.scrollTo(0, 0);
                  if (owner && !demo) void save(owner, { ...row, order });
                  else notify('Final bill applied in this tab.');
                }}
              />
            )}
            {page === 'Quote' && result && <AgentView {...editor} sample={demo} />}
          </fieldset>
        </>
      )}
      {modal === 'account' && <Account connected={connected} close={() => open(null)} />}
      {(modal === 'feedback' || modal === 'report') && (
        <Feedback calc={modal === 'report'} close={() => open(null)} />
      )}
    </AppShell>
  );
}
