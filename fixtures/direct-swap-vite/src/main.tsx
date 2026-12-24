import { useState } from 'react';
import { createRoot } from 'react-dom/client';
import { Card } from './Card.tsx';
import './style.css';

/** What `clsx` does, for the one shape used here. */
const cn = (first: string, rest: Record<string, boolean>) =>
  [first, ...Object.keys(rest).filter((name) => rest[name])].join(' ');

function App() {
  const [clicks, setClicks] = useState(0);
  return (
    <main>
      <button type="button" onClick={() => setClicks(clicks + 1)}>
        Clicked {clicks} times
      </button>
      {['Orders', 'Returns', 'Refunds'].map((name) => (
        <Card key={name} name={name} />
      ))}
      <p className={cn('tip', { 'pt-2': clicks < 99 })}>Set by a condition</p>
    </main>
  );
}

const root = document.getElementById('root');
if (root) createRoot(root).render(<App />);
