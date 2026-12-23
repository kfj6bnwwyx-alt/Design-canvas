// Where the pins of a comment on a whole document go, on the canvas and on a published board: along the top of its
// card, from the right, so they cover none of its text.

const STEP = 30;

export function docPinSpot(card: { x: number; y: number; width: number }, nth: number): { x: number; y: number } {
  return { x: Math.max(card.x, card.x + card.width - STEP * (nth + 1)), y: card.y };
}
