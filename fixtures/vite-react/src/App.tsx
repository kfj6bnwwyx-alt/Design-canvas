import { useState } from 'react';

const ORDERS = [
  { id: 1042, customer: 'Ada Lovelace', total: '$128.00' },
  { id: 1043, customer: 'Grace Hopper', total: '$64.50' },
  { id: 1044, customer: 'Alan Turing', total: '$312.20' },
];

// A scroll box inside the page: a wheel over it scrolls it, not the canvas.
const ACTIVITY = Array.from({ length: 12 }, (_, i) => `Order #${1030 + i} shipped`);

export function App() {
  // State the canvas must never disturb: clicks in Inspect mode don't reach it.
  const [count, setCount] = useState(0);
  return (
    <main className="page">
      <header className="hero">
        <h1>Dashboard</h1>
        <p className="lede">A tiny React app to try the canvas against.</p>
      </header>
      <section className="card">
        <div className="card-header">Recent orders</div>
        <ul className="orders">
          {ORDERS.map((o) => (
            <li key={o.id} className="order">
              <span className="order-id">#{o.id}</span>
              <span>{o.customer}</span>
              <span className="order-total">{o.total}</span>
            </li>
          ))}
        </ul>
      </section>
      <ul className="feed" aria-label="Activity">
        {ACTIVITY.map((a) => (
          <li key={a}>{a}</li>
        ))}
      </ul>
      <div className="actions">
        <button type="button" className="button" onClick={() => setCount((c) => c + 1)}>
          Clicked {count} times
        </button>
        <a className="link" href="#about">
          About
        </a>
      </div>
      {/* Motion that never ends, for the canvas to hold still in a screen nobody is using. */}
      <span className="live" aria-hidden="true" />
    </main>
  );
}
