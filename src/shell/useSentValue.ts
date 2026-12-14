import { useRef } from 'react';

/**
 * The last number a field sent while its prop was `prop`. Until the inspector
 * echoes a change back (the prop moves), fast repeated steps build on what was
 * sent instead of the stale prop; once the prop has moved it is the truth again,
 * and stays so if it later comes back to what it was (an undo).
 */
export function useSentValue<P>(prop: P) {
  const sent = useRef<{ n: number; base: P } | null>(null);
  if (sent.current && sent.current.base !== prop) sent.current = null;
  return {
    /** Remember `n`, sent on the prop as it is now. */
    remember: (n: number) => {
      sent.current = { n, base: prop };
    },
    /** Where a step starts: what was sent on this prop, else `fromProp()`. */
    start: (fromProp: () => number) => sent.current?.n ?? fromProp(),
  };
}
