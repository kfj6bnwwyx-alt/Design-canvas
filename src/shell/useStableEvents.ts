import { useState } from 'react';
import { useLatest } from './useLatest.ts';

/**
 * The same functions for the component's whole life, each calling the latest one given: event handlers for a memoized
 * component, which then redraws for what it shows and not because its parent made new closures. Only for handlers,
 * which run after the render; the set of names mustn't change.
 */
// biome-ignore lint/suspicious/noExplicitAny: anything callable, whatever it takes
export function useStableEvents<T extends { [K in keyof T]: (...args: any[]) => unknown }>(events: T): T {
  const latest = useLatest(events);
  const [stable] = useState(
    () =>
      Object.fromEntries(
        (Object.keys(events) as (keyof T)[]).map((name) => [
          name,
          (...args: unknown[]) => latest.current[name](...args),
        ]),
      ) as T,
  );
  return stable;
}
