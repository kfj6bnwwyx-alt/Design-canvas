// What changing the board means, apart from any state: each function takes a board and gives the next.

import {
  type Board,
  type Connector,
  type ConnectorEnd,
  type FrameModel,
  MAX_VARIANT_NAME,
  type Note,
  newId,
  nextVariantName,
} from './board.ts';
import { placeFrame } from './boardLayout.ts';
import type { Size } from './camera.ts';

type Sizes = Record<string, Size>;

export const withFrameChanged = (b: Board, id: string, edit: (frame: FrameModel) => FrameModel): Board => ({
  ...b,
  frames: b.frames.map((f) => (f.id === id ? edit(f) : f)),
});

export const withNotePatched = (b: Board, id: string, patch: Partial<Note>): Board => ({
  ...b,
  notes: b.notes.map((n) => (n.id === id ? { ...n, ...patch } : n)),
});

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
export const copyOfFrame = (b: Board, like: FrameModel, sizes: Sizes): FrameModel => ({
  ...placeFrame(b, like.path, like.device, sizes),
  ...(like.height && { height: like.height }),
});

/** A variant of `source`: same page and device, placed with the other screens, named Variant A, B… */
export const variantOfFrame = (b: Board, source: FrameModel, sizes: Sizes, name?: string): FrameModel => ({
  ...copyOfFrame(b, source, sizes),
  variant: { name: name?.slice(0, MAX_VARIANT_NAME) || nextVariantName(b.frames, source.id), of: source.id },
});

/** A screen on any page, to the right of the others. */
export const screenOnPage = (
  b: Board,
  sizes: Sizes,
  page: { path: string; device: string; name?: string; optionOf?: string },
): FrameModel => ({
  ...placeFrame(b, page.path, page.device, sizes),
  ...(page.name && { name: page.name }),
  ...(page.optionOf && { optionOf: page.optionOf }),
});

export const renamedVariant = (f: FrameModel, name: string): FrameModel =>
  f.variant ? { ...f, variant: { ...f.variant, name: name.slice(0, MAX_VARIANT_NAME) } } : f;

export const newNote = (x: number, y: number): Note => ({ id: newId('n'), x, y, runs: [] });

export const newConnector = (from: ConnectorEnd, to: ConnectorEnd): Connector => ({
  id: newId('c'),
  from,
  to,
  arrow: 'end',
  dash: false,
});
