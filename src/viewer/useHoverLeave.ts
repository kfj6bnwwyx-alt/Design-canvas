import { useEffect } from 'react';
import { useLatest } from '../shell/useLatest.ts';
import type { HoverWatch } from './hoverLeave.ts';

/** Calls `onLeft` with each screen the pointer may have left a hover box in, as the board sees the pointer again. */
export function useHoverLeave(watch: HoverWatch, onLeft: (screen: string) => void): void {
  const handler = useLatest(onLeft);
  useEffect(() => {
    // Only the board's own events get here: one over a page goes to the page.
    const onPointer = (e: PointerEvent) => {
      for (const screen of watch.seen(e.timeStamp)) handler.current(screen);
    };
    window.addEventListener('pointermove', onPointer, true);
    return () => window.removeEventListener('pointermove', onPointer, true);
  }, [watch, handler]);
}
