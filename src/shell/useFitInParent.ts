import { type RefObject, useLayoutEffect, useRef, useState } from 'react';
import type { Size } from '../model/viewport.ts';

/**
 * How big an element is and how much room its parent has, for placing it inside. Measured every render: what it holds
 * makes it taller, and resizing the window moves the edges.
 */
export function useFitInParent<E extends HTMLElement>(
  initial: Size,
): { ref: RefObject<E | null>; size: Size; area: Size } {
  const ref = useRef<E>(null);
  const [fit, setFit] = useState({ size: initial, area: { width: 0, height: 0 } });

  useLayoutEffect(() => {
    const el = ref.current;
    const parent = el?.parentElement;
    if (!el || !parent) return;
    const size = { width: el.offsetWidth, height: el.offsetHeight };
    const area = { width: parent.clientWidth, height: parent.clientHeight };
    setFit((f) => (same(f.size, size) && same(f.area, area) ? f : { size, area }));
  });

  return { ref, ...fit };
}

const same = (a: Size, b: Size) => a.width === b.width && a.height === b.height;
