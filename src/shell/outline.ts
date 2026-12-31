// The outline: a flat list of what's on the board, in the order it sits, to find things in and fly to. It lists; the
// board stays the home. Shared by the shell and the published viewer, so it knows nothing of either's state.

import { type Board, type CanvasItem, deviceOf, type FrameModel, frameLabel } from '../model/board.ts';
import { markedText } from '../model/notes.ts';
import { draftSlug } from '../shared/drafts.ts';
import type { Selection } from './selection.ts';

export type OutlineKind = 'screen' | 'draft' | 'doc' | 'note' | 'heading';

export interface OutlineEntry {
  kind: OutlineKind;
  /** The board item's id: a screen's, a note's or a document card's. */
  id: string;
  label: string;
  detail?: string;
  /** Its place among the screens that read exactly as it does, from the second on; its label has it too. */
  nth?: number;
}

/** What a document's title and pages are, by file name. A card whose file isn't here is shown by its file name. */
export type OutlineDocs = Record<string, { title: string; about?: string[] }>;

export const KIND_NAMES: Record<OutlineKind, string> = {
  screen: 'Screen',
  draft: 'Draft',
  doc: 'Document',
  note: 'Note',
  heading: 'Heading',
};

/** Things whose tops are within this of the row's first one are in the same row: screens in a row can differ a little. */
const ROW_TOLERANCE = 80;
const MAX_LABEL = 80;

interface Placed {
  entry: OutlineEntry;
  x: number;
  y: number;
}

const clip = (text: string): string => (text.length > MAX_LABEL ? `${text.slice(0, MAX_LABEL - 1).trimEnd()}…` : text);

function screenEntry(frame: FrameModel): OutlineEntry {
  const draft = draftSlug(frame.path);
  const named = frame.variant?.name || frame.name?.trim();
  const device = deviceOf(frame).name;
  if (draft) {
    return { kind: 'draft', id: frame.id, label: clip(named || draft), detail: `Draft · ${device}` };
  }
  const extra = frame.variant ? 'Variant' : frame.optionOf ? 'Option' : null;
  const where = [named ? device : null, frame.path].filter(Boolean).join(' · ');
  return {
    kind: 'screen',
    id: frame.id,
    label: clip(frameLabel(frame)),
    detail: extra ? `${extra} · ${where || frame.path}` : where,
  };
}

export const EMPTY_NOTE = 'Empty note';

/** A note's first line that says anything. */
export function noteLabel(text: string): string {
  const first = text
    .replaceAll('**', '')
    .split('\n')
    .map((line) => line.trim())
    .find(Boolean);
  return first ? clip(first) : EMPTY_NOTE;
}

/**
 * Everything on the board in reading order: top to bottom, and left to right within a row. A row is the things whose
 * tops are close, so screens set in one row stay in it however their heights or a note's tilt differ.
 */
export function outlineOf(board: Board, docs: OutlineDocs = {}): OutlineEntry[] {
  const placed: Placed[] = [
    ...board.frames.map((f) => ({ entry: screenEntry(f), x: f.x, y: f.y })),
    ...board.notes.map((n) => ({
      entry: { kind: 'note' as const, id: n.id, label: noteLabel(markedText(n.runs)) },
      x: n.x,
      y: n.y,
    })),
    ...(board.headings ?? []).map((h) => ({
      entry: { kind: 'heading' as const, id: h.id, label: clip(h.text), ...(h.sub && { detail: clip(h.sub) }) },
      x: h.x,
      y: h.y,
    })),
    ...(board.docs ?? []).map((d) => {
      const info = docs[d.slug];
      const about = info?.about?.length ? `About ${info.about.join(', ')}` : undefined;
      const entry: OutlineEntry = {
        kind: 'doc',
        id: d.id,
        label: clip(info?.title.trim() || d.slug),
        ...(about && { detail: about }),
      };
      return { entry, x: d.x, y: d.y };
    }),
  ];
  const byTop = placed.map((p, order) => ({ ...p, order })).sort((a, b) => a.y - b.y || a.order - b.order);
  const rows: (typeof byTop)[] = [];
  let rowTop = Number.NEGATIVE_INFINITY;
  for (const p of byTop) {
    if (p.y - rowTop > ROW_TOLERANCE) {
      rows.push([]);
      rowTop = p.y;
    }
    rows[rows.length - 1].push(p);
  }
  return numberTwins(rows.flatMap((row) => row.sort((a, b) => a.x - b.x || a.order - b.order).map((p) => p.entry)));
}

const isScreen = (e: OutlineEntry): boolean => e.kind === 'screen' || e.kind === 'draft';
const twinKey = (e: OutlineEntry): string => `${e.kind}\n${e.label}\n${e.detail ?? ''}`;

/**
 * Screens that read exactly alike, like a copy of one, can't be told apart in a list: from the second on, each gets its
 * place among its twins in the reading order, "Laptop (2)".
 */
export function numberTwins(entries: OutlineEntry[]): OutlineEntry[] {
  const total = new Map<string, number>();
  for (const e of entries) if (isScreen(e)) total.set(twinKey(e), (total.get(twinKey(e)) ?? 0) + 1);
  const seen = new Map<string, number>();
  return entries.map((e) => {
    if (!isScreen(e) || (total.get(twinKey(e)) ?? 0) < 2) return e;
    const nth = (seen.get(twinKey(e)) ?? 0) + 1;
    seen.set(twinKey(e), nth);
    return nth === 1 ? e : { ...e, label: numbered(e.label, nth), nth };
  });
}

/** A name with its place among those that read alike, where it has one. */
export const numbered = (name: string, nth?: number): string => (nth === undefined ? name : `${name} (${nth})`);

/** Which screens of a board read as one before them, and each one's number: by the screen's id. */
export const twinNumbers = (board: Board): Map<string, number> =>
  new Map(outlineOf(board).flatMap((e) => (e.nth === undefined ? [] : [[e.id, e.nth] as const])));

/** The entries whose label or detail has the query in it, ignoring case and the space around it. */
export function filterOutline(entries: OutlineEntry[], query: string): OutlineEntry[] {
  const q = query.trim().toLowerCase();
  if (!q) return entries;
  return entries.filter((e) => e.label.toLowerCase().includes(q) || e.detail?.toLowerCase().includes(q));
}

/** The board item an entry stands for: a draft is a screen. */
export const itemOf = (entry: OutlineEntry): CanvasItem => ({
  kind: entry.kind === 'screen' || entry.kind === 'draft' ? 'frame' : entry.kind,
  id: entry.id,
});

/** The entry a selection is on, if it is on one: a picked element is in its screen. */
export function entryIdOf(selection: Selection | null): string | null {
  if (!selection) return null;
  if (selection.kind === 'element') return selection.frameId;
  return selection.kind === 'connector' ? null : selection.id;
}
