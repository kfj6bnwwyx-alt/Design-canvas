import type { ReactElement } from 'react';

export interface Route {
  path: string;
  element: ReactElement;
}

/** The router of a two-page app: the page at the address, else the first. */
export function createRouter(routes: Route[]): () => ReactElement | undefined {
  return () => (routes.find((r) => r.path === window.location.pathname) ?? routes[0])?.element;
}
