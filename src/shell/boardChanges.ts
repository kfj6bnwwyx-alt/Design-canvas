// What changing the board means, apart from any state: each function takes a board and gives the next.

import { isDocSlug } from '../shared/docs.ts';
import {
  type Board,
  type Connector,
  type ConnectorEnd,
  DOC_WIDTH,
  type Doc,
  type FrameModel,
  type Heading,
  MAX_VARIANT_NAME,
  type Note,
  newId,
  nextVariantName,
  sizeOf,
} from './board.ts';
import { placeFrame } from './boardLayout.ts';
import { BOARD_VERSION, parseBoard } from './boardParse.ts';
import { DEFAULT_HEADING_SIZE, type HeadingAlign, type HeadingSize } from './headings.ts';
import type { Heights } from './shapes.ts';
import type { Size } from './viewport.ts';

type Sizes = Record<string, Size>;

export const withFrameChanged = (b: Board, id: string, edit: (frame: FrameModel) => FrameModel): Board => ({
  ...b,
  frames: b.frames.map((f) => (f.id === id ? edit(f) : f)),
});

export const withNotePatched = (b: Board, id: string, patch: Partial<Note>): Board => ({
  ...b,
  notes: b.notes.map((n) => (n.id === id ? { ...n, ...patch } : n)),
});

/** The headings: a board saved before there were any has none. */
export const headingsOf = (b: Board): Heading[] => b.headings ?? [];

export const withHeadingPatched = (b: Board, id: string, patch: Partial<Heading>): Board => ({
  ...b,
  headings: headingsOf(b).map((h) => (h.id === id ? { ...h, ...patch } : h)),
});

export const withHeading = (b: Board, heading: Heading): Board => ({ ...b, headings: [...headingsOf(b), heading] });

/** A heading at x, y: its top left, or with `align: 'right'` its top right. */
export const newHeading = (
  x: number,
  y: number,
  more: { text?: string; sub?: string; size?: HeadingSize; align?: HeadingAlign } = {},
): Heading => ({
  id: newId('h'),
  x,
  y,
  text: more.text ?? '',
  ...(more.sub && { sub: more.sub }),
  size: more.size ?? DEFAULT_HEADING_SIZE,
  ...(more.align === 'right' && { align: 'right' as const }),
});

/** The documents' cards: a board saved before there were any has none. */
export const docsOf = (b: Board): Doc[] => b.docs ?? [];

export const withDocPatched = (b: Board, id: string, patch: Partial<Doc>): Board => ({
  ...b,
  docs: docsOf(b).map((d) => (d.id === id ? { ...d, ...patch } : d)),
});

/**
 * Every card for the document `from` showing it under its new name. The same board when no card shows it. A card
 * already showing `to` is stale (the server never renames onto a file that's there, so its file is missing) and is
 * taken off with its lines: two cards for one file would otherwise share it until a reload dropped one of them.
 */
export function withDocRenamed(b: Board, from: string, to: string): Board {
  if (!docsOf(b).some((d) => d.slug === from)) return b;
  const stale = docsOf(b).filter((d) => d.slug === to);
  const cleared = stale.reduce((board, d) => withoutItem(board, d.id), b);
  return { ...cleared, docs: docsOf(cleared).map((d) => (d.slug === from ? { ...d, slug: to } : d)) };
}

/**
 * The cards the server kept under their saved names when this tab sent others (`keepSavedDocSlugs`): only the server
 * renames a document, so a tab that missed a rename follows it here. The same board when nothing changes.
 */
/** What the server kept hidden when this tab, having missed a save, sent its board (`keepSavedHidden`). */
export interface KeptHidden {
  /** Cards and notes it sent unhidden that stay hidden. */
  hidden: string[];
  /** Hidden cards and notes it had taken off, put back: untrusted until read. */
  docs: unknown[];
  notes: unknown[];
  /** The lines attached to those, put back with them. */
  connectors?: unknown[];
}

/**
 * The board with what the server kept hidden: those cards and notes hidden again, and any it put back read as a saved
 * board's are, so a tab that missed a save adopts the flag rather than sending it away again. The same board when
 * nothing changes or what came back can't be read.
 */
export function withKeptHidden(b: Board, kept: KeptHidden): Board {
  if (!kept.hidden.length && !kept.docs.length && !kept.notes.length) return b;
  const hide = new Set(kept.hidden);
  const mark = <T extends { id: string; hiddenFromAI?: boolean }>(i: T): T =>
    hide.has(i.id) ? { ...i, hiddenFromAI: true } : i;
  const read = parseBoard({
    version: BOARD_VERSION,
    ...b,
    docs: [...docsOf(b).map(mark), ...kept.docs],
    notes: [...b.notes.map(mark), ...kept.notes],
    connectors: [...b.connectors, ...(kept.connectors ?? [])],
  });
  return read ?? b;
}

/** A change the server made to what this tab sent, which the tab adopts. */
export type BoardFix = (b: Board) => Board;

/**
 * What the server kept from a save, as one change: names only the server gives a card (`withDocSlugs`), and hides a
 * tab that missed a save can't take back (`withKeptHidden`).
 */
export const serverFix =
  ({ kept, slugs }: { kept?: KeptHidden | null; slugs?: Record<string, string> | null }): BoardFix =>
  (b) => {
    const named = slugs ? withDocSlugs(b, slugs) : b;
    return kept ? withKeptHidden(named, kept) : named;
  };

/**
 * The same change in a step of undo's history: undo and redo never bring back what the server refused, which a save
 * from a step would then send as if meant. A hide or un-hide made in this tab, of anything the server didn't keep, is
 * untouched and still undoes.
 */
export const fixSnapshot =
  <S extends { board: Board }>(fix: BoardFix) =>
  (s: S): S => {
    const board = fix(s.board);
    return board === s.board ? s : { ...s, board };
  };

export function withDocSlugs(b: Board, slugs: Record<string, string>): Board {
  const name = (d: Doc) => (Object.hasOwn(slugs, d.id) && isDocSlug(slugs[d.id]) ? slugs[d.id] : d.slug);
  if (!docsOf(b).some((d) => name(d) !== d.slug)) return b;
  return { ...b, docs: docsOf(b).map((d) => ({ ...d, slug: name(d) })) };
}

export const withDoc = (b: Board, doc: Doc): Board => ({ ...b, docs: [...docsOf(b), doc] });

export const withConnectorPatched = (b: Board, id: string, patch: Partial<Connector>): Board => ({
  ...b,
  connectors: b.connectors.map((c) => (c.id === id ? { ...c, ...patch } : c)),
});

export const withFrame = (b: Board, frame: FrameModel): Board => ({ ...b, frames: [...b.frames, frame] });
export const withNote = (b: Board, note: Note): Board => ({ ...b, notes: [...b.notes, note] });
export const withConnector = (b: Board, connector: Connector): Board => ({
  ...b,
  connectors: [...b.connectors, connector],
});

const attachedTo = (end: ConnectorEnd, gone: (id: string) => boolean) => 'item' in end && gone(end.item);

/** The board without one thing on it, and the lines attached to it. */
export function withoutItem(b: Board, id: string): Board {
  const gone = (item: string) => item === id;
  return {
    ...b,
    frames: b.frames.filter((f) => f.id !== id),
    notes: b.notes.filter((n) => n.id !== id),
    ...(b.docs && { docs: b.docs.filter((d) => d.id !== id) }),
    ...(b.headings && { headings: b.headings.filter((h) => h.id !== id) }),
    connectors: b.connectors.filter((c) => c.id !== id && !attachedTo(c.from, gone) && !attachedTo(c.to, gone)),
  };
}

/** The board without these screens, and the lines attached to them. */
export function withoutFrames(b: Board, ids: string[]): Board {
  const removed = new Set(ids);
  const gone = (item: string) => removed.has(item);
  return {
    ...b,
    frames: b.frames.filter((f) => !removed.has(f.id)),
    connectors: b.connectors.filter((c) => !attachedTo(c.from, gone) && !attachedTo(c.to, gone)),
  };
}

/** A new screen to the right of the others, copying `like`'s page and size. */
export const copyOfFrame = (b: Board, like: FrameModel, sizes: Sizes, heights: Heights = {}): FrameModel => ({
  ...placeFrame(b, like.path, like.device, sizes, heights, { height: sizeOf(like, sizes).height, near: like }),
  ...(like.height && { height: like.height }),
});

/** A variant of `source`: same page and device, placed with the other screens, named Variant A, B… */
export const variantOfFrame = (
  b: Board,
  source: FrameModel,
  sizes: Sizes,
  name?: string,
  heights: Heights = {},
): FrameModel => ({
  ...copyOfFrame(b, source, sizes, heights),
  variant: { name: name?.slice(0, MAX_VARIANT_NAME) || nextVariantName(b.frames, source.id), of: source.id },
});

/** What marks a screen as an option: the screen it's for, and for a component's, which one and what it adds. */
export type OptionMark = Pick<FrameModel, 'adds' | 'component'> & { optionOf: string };

/** A screen on any page, to the right of the others. */
export const screenOnPage = (
  b: Board,
  sizes: Sizes,
  page: { path: string; device: string; height?: number; name?: string } & Partial<OptionMark>,
  heights: Heights = {},
): FrameModel => ({
  ...placeFrame(b, page.path, page.device, sizes, heights, { height: page.height }),
  ...(page.height !== undefined && { height: page.height }),
  ...(page.name && { name: page.name }),
  ...(page.optionOf && { optionOf: page.optionOf }),
  ...(page.adds && { adds: page.adds }),
  ...(page.component && { component: page.component }),
});

export const renamedVariant = (f: FrameModel, name: string): FrameModel =>
  f.variant ? { ...f, variant: { ...f.variant, name: name.slice(0, MAX_VARIANT_NAME) } } : f;

export const newNote = (x: number, y: number): Note => ({ id: newId('n'), x, y, runs: [] });

/** A card for the document in `slug`, its top left at x, y. */
export const newDoc = (x: number, y: number, slug: string): Doc => ({
  id: newId('d'),
  x,
  y,
  slug,
  width: DOC_WIDTH.default,
});

export const newConnector = (from: ConnectorEnd, to: ConnectorEnd): Connector => ({
  id: newId('c'),
  from,
  to,
  arrow: 'end',
  dash: false,
});
