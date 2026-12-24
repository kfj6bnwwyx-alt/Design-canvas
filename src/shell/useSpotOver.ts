import { type CSSProperties, type RefObject, useLayoutEffect, useState } from 'react';

/** Where a popup of this size goes, in px of the window, or null for where it would sit anyway. */
export type SpotFor = (size: { width: number; height: number }) => { left: number; top: number } | null;

/**
 * A popup moved from where its stylesheet puts it to a place of the window's, worked out once as it opens. It stays a
 * child of `anchor`, so presses in it still count as inside.
 */
export function useSpotOver(open: boolean, anchor: RefObject<HTMLElement | null>, spotFor: SpotFor) {
  const [popup, setPopup] = useState<HTMLElement | null>(null);
  const [style, setStyle] = useState<CSSProperties>();
  // biome-ignore lint/correctness/useExhaustiveDependencies: worked out as it opens, not as the board moves under it
  useLayoutEffect(() => {
    if (!open || !popup || !anchor.current) return setStyle(undefined);
    const spot = spotFor({ width: popup.offsetWidth, height: popup.offsetHeight });
    const from = anchor.current.getBoundingClientRect();
    setStyle(
      spot ? { left: spot.left - from.left, top: spot.top - from.top, right: 'auto', bottom: 'auto' } : undefined,
    );
  }, [open, popup]);
  return [setPopup, style] as const;
}
