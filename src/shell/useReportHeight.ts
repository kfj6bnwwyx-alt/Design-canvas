import { useEffect, useRef } from 'react';

/** Report an element's height as its text makes it grow, for lines that end at its edge. */
export function useReportHeight(id: string, onHeight: (id: string, height: number) => void) {
  const ref = useRef<HTMLDivElement>(null);
  useEffect(() => {
    const el = ref.current;
    if (!el) return;
    const observer = new ResizeObserver(() => onHeight(id, el.offsetHeight));
    observer.observe(el);
    return () => observer.disconnect();
  }, [id, onHeight]);
  return ref;
}
