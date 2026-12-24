import { useCallback, useRef, useState } from 'react';

/** An element's height as it changes, for one that's only sometimes there. */
export function useMeasuredHeight(initial: number) {
  const [height, setHeight] = useState(initial);
  const watching = useRef<ResizeObserver | null>(null);
  const ref = useCallback((el: HTMLElement | null) => {
    watching.current?.disconnect();
    watching.current = null;
    if (!el) return;
    setHeight(el.offsetHeight);
    watching.current = new ResizeObserver(() => setHeight(el.offsetHeight));
    watching.current.observe(el);
  }, []);
  return [ref, height] as const;
}
