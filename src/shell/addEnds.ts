// Where a screen Claude added ended up when its page sent it elsewhere (a redirect), and who else shows that address.
// A board can then hold two screens of one page at one size, the second named "Laptop (2)", which is worth saying.

import type { FrameModel } from '../model/board.ts';
import { samePage } from '../shared/paths.ts';

export interface AddEnd {
  /** The address the screen is at now, which isn't the one it was asked for. */
  page: string;
  /** The names of the other screens that show it at this size. */
  sharedWith: string[];
}

/** The other ordinary screens that show this screen's page at its size. */
export function twinsOf(frames: FrameModel[], frame: FrameModel): FrameModel[] {
  if (frame.variant) return [];
  return frames.filter(
    (f) => f.id !== frame.id && !f.variant && f.device === frame.device && samePage(f.path, frame.path),
  );
}

/** Null for a screen that is where it was asked to be (or is gone), or `frameId`'s new address and who shows it too. */
export function addEnd(
  frames: FrameModel[],
  frameId: string,
  asked: string,
  nameOf: (frame: FrameModel) => string,
): AddEnd | null {
  const frame = frames.find((f) => f.id === frameId);
  if (!frame || samePage(frame.path, asked)) return null;
  return { page: frame.path, sharedWith: twinsOf(frames, frame).map(nameOf) };
}

/** What the person is told when the screen ended where another already is; null when it didn't. */
export function twinNotice(name: string, asked: string, end: AddEnd): string | null {
  if (!end.sharedWith.length) return null;
  const who = end.sharedWith.length === 1 ? end.sharedWith[0] : `${end.sharedWith.length} other screens`;
  return `${name} was added at ${asked}, which the app sends to ${end.page}, where ${who} already shows it at this size. Delete one of them.`;
}
