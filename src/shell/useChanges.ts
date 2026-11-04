import { useCallback, useLayoutEffect, useRef } from 'react';

/**
 * Changes to a piece of state that build on each other, even several in one tick: `latest` is already up to date when
 * the next one reads it, ahead of React's render. Everything that changes the state has to go through `change`.
 */
export function useChanges<T>(value: T, set: (next: T) => void) {
  const latest = useRef(value);
  useLayoutEffect(() => {
    latest.current = value;
  });
  const change = useCallback(
    (edit: (current: T) => T) => {
      latest.current = edit(latest.current);
      set(latest.current);
    },
    [set],
  );
  return { latest, change };
}
