// The route table the canvas reads as text (e2e/paramRoutes.spec.ts). Nothing loads it: serve.mjs answers the pages.
import { createBrowserRouter } from 'react-router-dom';
import { Order } from './Order.jsx';

export const router = createBrowserRouter([
  { path: '/orders/new', element: null },
  { path: '/orders/:id', Component: Order },
]);
