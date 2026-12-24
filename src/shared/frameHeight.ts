// The heights a screen can have, for the board and for what Claude asks of it.

export const MIN_FRAME_HEIGHT = 200;
export const MAX_FRAME_HEIGHT = 20_000;

/** A height a frame can have: whole pixels, within limits. */
export const clampFrameHeight = (height: number): number =>
  Math.round(Math.min(MAX_FRAME_HEIGHT, Math.max(MIN_FRAME_HEIGHT, height)));

/** A height asked for, within those limits, or none when it isn't one. */
export const askedHeight = (height: unknown): number | undefined =>
  typeof height === 'number' && height > 0 && Number.isFinite(height) ? clampFrameHeight(height) : undefined;
