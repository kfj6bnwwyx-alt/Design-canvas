import { createRoot } from 'react-dom/client';
import { Orders } from './Orders.tsx';
import { Returns } from './Returns.tsx';
import './style.css';

const root = document.getElementById('root');
if (root)
  createRoot(root).render(
    <main>
      <Orders count={12} />
      <Returns count={3} />
    </main>,
  );
