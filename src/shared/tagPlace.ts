// Where the inspector draws the selected element's name tag (overlay.ts), in page px, so that the board can keep the
// bar at an element clear of it (elementBar.ts).

/** From the element's top up to the tag's top. */
export const TAG_ABOVE = 20;
/** From the element's bottom down to the tag's, where it goes under. */
export const TAG_BELOW = 2;
/** The tag's own height: 11px type at 1.6. */
export const TAG_HEIGHT = 18;

/** An element this near the top of its page has its tag under it. */
export const tagGoesBelow = (top: number): boolean => top < TAG_ABOVE;
