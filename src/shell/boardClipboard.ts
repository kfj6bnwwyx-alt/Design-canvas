// The board's own clipboard: a screen or a note copied (⌘C, the menu) and pasted (⌘V, the menu), as many times as wanted.
// It lives in memory, in this tab, and holds a snapshot of what was copied, so a paste still works after the original is
// edited or deleted. It is separate from the system clipboard, which a page's text and the panel's fields keep. A paste
// is a duplicate (duplicates.ts) of the snapshot: an ordinary screen or note, at the pointer or beside the original. A
// document card isn't copied, as it isn't duplicated (a board shows each document once).

import {
  type Board,
  type CanvasItem,
  type FrameModel,
  type Heading,
  NOTE_SIZE,
  type Note,
  sizeOf,
} from '../model/board.ts';
import { MAX_HEADINGS, MAX_NOTES } from '../model/boardParse.ts';
import {
  type Duplicate,
  FULL_BOARD,
  FULL_HEADINGS,
  FULL_NOTES,
  frameCopy,
  headingCopy,
  NO_ROOM,
  noteCopy,
} from '../model/duplicates.ts';
import type { Heights } from '../model/shapes.ts';
import type { Size } from '../model/viewport.ts';
import { MAX_SCREENS } from '../shared/proposal.ts';

type Sizes = Record<string, Size>;
interface Point {
  x: number;
  y: number;
}

/** What was copied, as it was: a screen with the size it was drawn at, or a note with its height. */
export type Clip =
  | { kind: 'frame'; frame: FrameModel; size: Size }
  | { kind: 'note'; note: Note; height: number }
  | { kind: 'heading'; heading: Heading };

/** Why nothing is pasted: nothing was copied. */
export const NOTHING_COPIED = 'Nothing is copied';

/** A snapshot of a screen or note on the board; null for anything else, or what isn't there. */
export function clipOf(b: Board, item: CanvasItem, sizes: Sizes, heights: Heights = {}): Clip | null {
  if (item.kind === 'frame') {
    const frame = b.frames.find((f) => f.id === item.id);
    return frame ? { kind: 'frame', frame: { ...frame }, size: sizeOf(frame, sizes) } : null;
  }
  if (item.kind === 'note') {
    const note = b.notes.find((n) => n.id === item.id);
    if (!note) return null;
    const copy = { ...note, runs: note.runs.map((r) => ({ ...r })) };
    return { kind: 'note', note: copy, height: heights[note.id] ?? NOTE_SIZE.height };
  }
  if (item.kind === 'heading') {
    const heading = b.headings?.find((h) => h.id === item.id);
    return heading ? { kind: 'heading', heading: { ...heading } } : null;
  }
  return null;
}

/** Whether `item` can be copied at all. */
export const canCopy = (item: CanvasItem | null): boolean =>
  item?.kind === 'frame' || item?.kind === 'note' || item?.kind === 'heading';

function pasteHeading(b: Board, copied: Heading, sizes: Sizes, heights: Heights, at?: Point): Duplicate | null {
  if ((b.headings?.length ?? 0) >= MAX_HEADINGS) return null;
  const here = b.headings?.find((h) => h.id === copied.id);
  const heading = here ? { ...copied, x: here.x, y: here.y } : copied;
  const copy = headingCopy(b, heading, sizes, heights, at);
  return copy ? { kind: 'heading', heading: copy } : null;
}

/**
 * The paste of `clip` onto `b`: at `at` if that's free, else beside it, or, with no `at`, beside the original, where it
 * is now if it's still on the board. Null when nothing more can be added or there's no room.
 */
export function pasteOf(b: Board, clip: Clip, sizes: Sizes, heights: Heights = {}, at?: Point): Duplicate | null {
  if (clip.kind === 'frame') {
    if (b.frames.length >= MAX_SCREENS) return null;
    const here = b.frames.find((f) => f.id === clip.frame.id);
    const frame = here ? { ...clip.frame, x: here.x, y: here.y } : clip.frame;
    const copy = frameCopy(b, frame, { ...sizes, [frame.id]: clip.size }, heights, at);
    return copy ? { kind: 'frame', frame: copy } : null;
  }
  if (clip.kind === 'heading') return pasteHeading(b, clip.heading, sizes, heights, at);
  if (b.notes.length >= MAX_NOTES) return null;
  const here = b.notes.find((n) => n.id === clip.note.id);
  const note = here ? { ...clip.note, x: here.x, y: here.y } : clip.note;
  const copy = noteCopy(b, note, sizes, { ...heights, [note.id]: clip.height }, at);
  return copy ? { kind: 'note', note: copy } : null;
}

/** Why `clip` can't be pasted now, to show on the greyed-out Paste; null when it can. */
export function whyNotPasted(b: Board, clip: Clip | null, sizes: Sizes, heights: Heights = {}, at?: Point) {
  if (!clip) return NOTHING_COPIED;
  if (clip.kind === 'frame' && b.frames.length >= MAX_SCREENS) return FULL_BOARD;
  if (clip.kind === 'note' && b.notes.length >= MAX_NOTES) return FULL_NOTES;
  if (clip.kind === 'heading' && (b.headings?.length ?? 0) >= MAX_HEADINGS) return FULL_HEADINGS;
  return pasteOf(b, clip, sizes, heights, at) ? null : NO_ROOM;
}

let held: Clip | null = null;
let onlyHereAt = 0;

/** The one thing copied, shared by every part of the shell; lost with the page. */
export const boardClipboard = {
  get: (): Clip | null => held,
  set: (clip: Clip | null): void => {
    held = clip;
  },
  /** A copy made at `at` reached only this tab, because the browser refused to write the system clipboard. */
  onlyHere: (at: number): void => {
    onlyHereAt = at;
  },
  /** Whether a copy on the system clipboard, made at `at`, is older than one only this tab has. */
  outdates: (at: number): boolean => at < onlyHereAt,
};
