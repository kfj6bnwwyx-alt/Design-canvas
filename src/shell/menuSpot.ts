// Where a menu opened from a field in the panel goes. The panel scrolls, and what scrolls clips: a list hung under
// its button is cut off by the panel's edge. So it is placed against the window instead, under the button where
// there is room and over it where there is more, and never taller than the room it has.

/** The gap between the button and its menu, and between the menu and the window's edge. */
const GAP = 4;
const EDGE = 8;

export interface MenuSpot {
  left: number;
  /** From the window's top, for a menu under its button. */
  top?: number;
  /** From the window's bottom, for a menu over its button. */
  bottom?: number;
  maxHeight: number;
}

interface Box {
  left: number;
  top: number;
  bottom: number;
}

interface Size {
  width: number;
  height: number;
}

/** Over or under the button. */
export type MenuSide = 'above' | 'below';

/**
 * The place for a menu that wants `wanted` px of height and is `width` px wide, by a button in a window. A side
 * preferred is taken where the menu fits there.
 */
export function menuSpot(button: Box, wanted: number, view: Size, width: number, prefer?: MenuSide): MenuSpot {
  const left = Math.max(EDGE, Math.min(button.left, view.width - width - EDGE));
  const below = view.height - button.bottom - GAP - EDGE;
  const above = button.top - GAP - EDGE;
  const over = prefer === 'above' && wanted <= above;
  if (!over && (wanted <= below || below >= above))
    return { left, top: button.bottom + GAP, maxHeight: Math.max(0, below) };
  return { left, bottom: view.height - button.top + GAP, maxHeight: above };
}
