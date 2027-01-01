import { useCallback, useEffect, useMemo, useRef, useState } from 'react';
import { type EditPages, editPagesFor } from '../model/editPages.ts';
import { isObject } from '../shared/guards.ts';
import { type KnownRoutes, NONE_READ } from '../shared/routePatterns.ts';
import { knownFrom, type RouteChange, settingIn } from '../shared/routeSetting.ts';
import { latestOnly } from './latestOnly.ts';
import { acting } from './pageKey.ts';
import { useServerEvent } from './serverEvents.ts';
import type { Trouble } from './useTrouble.ts';

const ROUTES = '/__canvas/api/routes';

/** How long the code has to be still before the routes are read again. */
const QUIET = 1000;

const NOT_SAVED = 'That wasn’t saved: the canvas didn’t answer.';

const sameRoutes = (a: KnownRoutes, b: KnownRoutes) => JSON.stringify(a) === JSON.stringify(b);

/** Ask the server for a change: its answer, or why there was none. */
async function askFor(change: RouteChange): Promise<{ setting: unknown } | string> {
  const res = await acting(`${ROUTES}/setting`, {
    method: 'POST',
    headers: { 'content-type': 'application/json' },
    body: JSON.stringify(change),
  }).catch(() => null);
  const answer: unknown = await res?.json().catch(() => null);
  if (res?.ok && isObject(answer)) return { setting: answer.setting };
  return isObject(answer) && typeof answer.error === 'string' ? answer.error : NOT_SAVED;
}

export interface RoutesApi {
  /** Which addresses are one page for edits. */
  pages: EditPages;
  /** Keep a route's addresses apart, have them share edits again, or say a route is one: saved in the project's `.canvas/routes.json`. */
  change: (change: RouteChange) => void;
}

/**
 * Which addresses are one page for edits, from the routes the project's code names and what the person says of them
 * (`.canvas/routes.json`): read as the board opens, again once the code has changed, and as that file does. An answer
 * that doesn't come leaves what was known. A file that can't be used is said over the board until it's put right.
 */
export function useRoutes({ say, unsay }: Pick<Trouble, 'say' | 'unsay'>): RoutesApi {
  const [known, setKnown] = useState(NONE_READ);
  const [problem, setProblem] = useState<string | null>(null);
  const answer = useRef<unknown>(null);
  const latest = useRef(latestOnly());
  const timer = useRef<ReturnType<typeof setTimeout>>(undefined);

  const take = useCallback((next: unknown) => {
    answer.current = next;
    const routes = knownFrom(next);
    setKnown((was) => (sameRoutes(was, routes) ? was : routes));
    setProblem(settingIn(next).problem);
  }, []);

  const read = async () => {
    const current = latest.current();
    try {
      const res = await acting(ROUTES);
      if (!res.ok) return;
      const next: unknown = await res.json();
      if (current()) take(next);
    } catch {
      // The server is away: what was known stands.
    }
  };

  const change = async (wanted: RouteChange) => {
    const got = await askFor(wanted);
    if (typeof got === 'string') return say(got);
    // Any read still on its way was asked before the change.
    latest.current();
    if (isObject(answer.current)) take({ ...answer.current, setting: got.setting });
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
  useServerEvent('route-setting', () => void read());
  useEffect(() => {
    if (!problem) return;
    say(problem, true);
    return () => unsay(problem);
  }, [problem, say, unsay]);

  const pages = useMemo(() => editPagesFor(known), [known]);
  return { pages, change: (wanted) => void change(wanted) };
}
