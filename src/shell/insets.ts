// What floats over the stage, measured: how far in from the stage's edge each covering thing reaches, so what is brought
// into view is clear of it. Where a thing sits in the DOM says nothing about whether it covers the stage; its box does.

/** A box on the screen, as `getBoundingClientRect` gives it. */
export interface ScreenRect {
  left: number;
  top: number;
  right: number;
  bottom: number;
}

const overlaps = (a: ScreenRect, b: ScreenRect) =>
  a.left < b.right && b.left < a.right && a.top < b.bottom && b.top < a.bottom;

/** How far in from the stage's left edge `cover` reaches, and `gap` past it; 0 for one that isn't over the stage. */
export function leftInset(stage: ScreenRect, cover: ScreenRect | null, gap: number): number {
  if (!cover || !overlaps(stage, cover)) return 0;
  return Math.max(0, cover.right - stage.left + gap);
}
