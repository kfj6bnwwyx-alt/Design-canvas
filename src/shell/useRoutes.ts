import { useEffect, useMemo, useRef, useState } from 'react';
import { type KnownRoutes, NONE_READ, parseRoutes } from '../shared/routePatterns.ts';
import { type EditPages, editPagesFor } from './editPages.ts';
import { latestOnly } from './latestOnly.ts';
import { useServerEvent } from './serverEvents.ts';

const ROUTES = '/__canvas/api/routes';

/** How long the code has to be still before the routes are read again. */
const QUIET = 1000;

const sameRoutes = (a: KnownRoutes, b: KnownRoutes) => JSON.stringify(a) === JSON.stringify(b);

/**
 * Which addresses are one page for edits, from the routes the project's code names: read as the board opens and again
 * once the code has changed. An answer that doesn't come leaves what was known.
 */
export function useRoutes(): EditPages {
  const [known, setKnown] = useState(NONE_READ);
  const latest = useRef(latestOnly());
  const timer = useRef<ReturnType<typeof setTimeout>>(undefined);

  const read = async () => {
    const current = latest.current();
    try {
      const res = await fetch(ROUTES);
      if (!res.ok) return;
      const next = parseRoutes(await res.json());
      if (current()) setKnown((was) => (sameRoutes(was, next) ? was : next));
    } catch {
      // The server is away: what was known stands.
    }
  };

  // biome-ignore lint/correctness/useExhaustiveDependencies: read once as the board opens
  useEffect(() => {
    void read();
    return () => clearTimeout(timer.current);
  }, []);
  useServerEvent('code-changed', () => {
    clearTimeout(timer.current);
    timer.current = setTimeout(() => void read(), QUIET);
  });
  return useMemo(() => editPagesFor(known), [known]);
}
