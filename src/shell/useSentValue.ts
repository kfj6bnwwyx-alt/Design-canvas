import { useRef } from 'react';

/**
 * The last number a field sent and the prop it was based on. Until the inspector
 * echoes a change back (the prop moves), fast repeated steps build on what was
 * sent instead of the stale prop; once the prop has moved, it is the truth again.
 */
export function useSentValue<P>() {
  const sent = useRef<{ n: number; base: P } | null>(null);
  return {
    /** Remember `n`, sent while the prop was `base`. */
    remember: (n: number, base: P) => {
      sent.current = { n, base };
    },
    /** Where a step starts: what was sent on this prop, else `fromProp()`. */
    start: (base: P, fromProp: () => number) => (sent.current?.base === base ? sent.current.n : fromProp()),
  };
}
