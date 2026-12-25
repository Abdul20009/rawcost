import {
  ArrowRight,
  Box,
  Calculator,
  FolderOpen,
  KeyRound,
  LogOut,
  MessageCircle,
  Ship,
} from 'lucide-react';
import type { ReactNode } from 'react';
import { sample } from '../lib/order.ts';
import { calculate } from '../lib/calculator.ts';
import { Line, ngn, pct } from './Fields.tsx';

export function AppShell({
  home,
  calc,
  orders,
  login,
  logout,
  feedback,
  account,
  children,
  busy,
}: {
  home: () => void;
  calc: () => void;
  orders: () => void;
  login: () => void;
  logout: () => void;
  feedback: () => void;
  account: string | null;
  children: ReactNode;
  busy: boolean;
}) {
  return (
    <>
      <header>
        <nav>
          <button className="brand" onClick={home}>
            <span>
              <Box size={24} />
            </span>
            RawCost
          </button>
          <div className="navlinks">
            <button disabled={busy} onClick={calc}>
              <Calculator />
              Calculator
            </button>
            <button disabled={busy} onClick={orders}>
              <FolderOpen />
              My orders
            </button>
          </div>
          <button className="btn-secondary" disabled={busy} onClick={account ? logout : login}>
            {account ? (
              <>
                <LogOut />
                Sign out
              </>
            ) : (
              <>
                <KeyRound />
                Sign in
              </>
            )}
          </button>
        </nav>
      </header>
      <main>{children}</main>
      <footer>
        <span>RawCost · Free beta for Nigerian importers</span>
        <button onClick={feedback}>
          <MessageCircle />
          Feedback & privacy
        </button>
      </footer>
    </>
  );
}
const example = calculate(sample()).base;
export function Home({ start, trySample }: { start: () => void; trySample: () => void }) {
  return (
    <>
      <div className="hero">
        <section>
          <div className="tag">
            <Ship size={17} /> Importing into Nigeria
          </div>
          <h1>Know your cost before you pay.</h1>
          <p>
            Turn your supplier’s price, shipping and customs charges into a cost per item in naira.
            See what you’ll earn at your selling price.
          </p>
          <div className="actions">
            <button className="btn-primary" onClick={start}>
              Calculate my costs <ArrowRight />
            </button>
            <button className="btn-secondary" onClick={trySample}>
              Try a sample order
            </button>
          </div>
          <p className="hint">Free during beta. No account needed to calculate.</p>
        </section>
        <div className="scene">
          <img alt="" src="/harbour.svg" />
          <button className="ticket" onClick={trySample}>
            <div className="row">
              <b>100 USB chargers</b>
              <span className="tag">Sample</span>
            </div>
            <Line name="Landed cost per item" value={ngn(example.lines[0].unit)} />
            <Line name="Profit at ₦7,500 each" value={ngn(example.profit)} />
            <div className="row">
              <span>{pct(example.margin)} margin</span>
              <span>View the maths →</span>
            </div>
          </button>
        </div>
      </div>
      <div className="strip">
        <div>
          <h3>Price a mixed shipment</h3>
          <p>Split freight by weight, volume or goods value. Use USD, CNY or NGN.</p>
        </div>
        <div>
          <h3>Check the risk</h3>
          <p>Try a higher exchange rate or a longer port delay before sending a deposit.</p>
        </div>
        <div>
          <h3>Check the final bill</h3>
          <p>Save a private order, track free days and compare receipts with your estimate.</p>
        </div>
      </div>
    </>
  );
}
