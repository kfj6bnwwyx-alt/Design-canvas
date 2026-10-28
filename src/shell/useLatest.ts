import { useLayoutEffect, useRef } from 'react';

/**
 * A ref that always holds the latest value. Long-lived listeners (window
 * events, postMessage) read it to call the current handler without being
 * re-subscribed on every render.
 */
export function useLatest<T>(value: T) {
  const ref = useRef(value);
  useLayoutEffect(() => {
    ref.current = value;
  });
  return ref;
}
