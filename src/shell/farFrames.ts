// Whether a screen at rest may go without a frame for its snapshot while it's far from view (nearView.ts). Only a heavy
// saved page is worth it: a light one costs little to keep, and would only load again on the way back.

/** A saved page of at least this many bytes is heavy. */
export const HEAVY_SNAPSHOT = 500_000;
/** So is a page of this many elements, however little it saves: the elements are what a frame has to hold. */
export const HEAVY_ELEMENTS = 2_000;

export interface FarFrameFacts {
  resting: boolean;
  /** Something on the board follows into its page (followedScreens.ts). */
  followed: boolean;
  /** As the snapshot store knows it; not known counts as up. */
  appUp: boolean | null;
  /** The saved page's size in bytes, when the server said it. */
  size: number | undefined;
  /** The page's element count, when the server said it. */
  elements?: number;
}

/**
 * Whether the screen's frame may be left out while it's far from view. Not while the app is down, when its snapshot is
 * what there is of the screen: it's read and its links are followed.
 */
export const mayLeaveFrameOut = ({ resting, followed, appUp, size, elements }: FarFrameFacts): boolean =>
  resting && !followed && appUp !== false && ((size ?? 0) >= HEAVY_SNAPSHOT || (elements ?? 0) >= HEAVY_ELEMENTS);
