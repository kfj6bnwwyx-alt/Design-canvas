import { Button } from './ui/Button.tsx';
import { Notice } from './ui/Notice.tsx';

export function App() {
  return (
    <main className="home">
      <p className="intro">Written by the page and nowhere else</p>
      <Notice />
      {/* The same classes as the component's own button: only one of the two is the page's. */}
      <button type="button" className="btn btn-primary">
        Ask us about an order
      </button>
      <Button kind="primary">Track a delivery today</Button>
      <ul className="stock">
        {['Lamp', 'Chair', 'Desk'].map((name) => (
          <li className="stock-row" key={name}>
            {name}
          </li>
        ))}
      </ul>
    </main>
  );
}
