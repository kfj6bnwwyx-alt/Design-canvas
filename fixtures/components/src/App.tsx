import { Home } from './pages/Home.tsx';
import { Orders } from './pages/Orders.tsx';
import { createRouter } from './router.tsx';

const Page = createRouter([
  { path: '/', element: <Home /> },
  { path: '/orders', element: <Orders /> },
]);

export function App() {
  return <Page />;
}
