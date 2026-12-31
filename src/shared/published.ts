// The pieces of a published board (SPEC.md phase 8) that know nothing of the board itself: its files' names, what a
// screen on it shows, its pins, documents and lines' ends. The whole of it is `src/model/publishedBoard.ts`.

import { docTitle, MAX_DOC, parseDoc } from './docs.ts';
import { isObject } from './guards.ts';

export const PUBLISHED_VERSION = 1;

/** The board's data, beside the viewer's page. */
export const PUBLISHED_FILE = 'board.json';
/** The inspector that only reads, beside the viewer's page: published drafts load it, and a site of the person's own can. */
export const PUBLISHED_INSPECTOR = 'inspector.js';
/** The attribute on the inspector's tag naming the boards that may switch it on: origins, space-separated, or `self`. */
export const BOARD_ATTRIBUTE = 'data-canvas-board';
/**
 * The attribute the canvas's server puts on the inspector's tag in a last-seen snapshot's page, and nowhere else: only a
 * snapshot's inspector acts on `press-at` (`viewMessages.ts`). A board can't set it: it is read from the page's own tag.
 */
export const SNAPSHOT_ATTRIBUTE = 'data-canvas-snapshot';
/** In `BOARD_ATTRIBUTE`: the board is served from the same place as this page, as a published draft's is. */
export const SAME_SITE = 'self';

/**
 * What a screen shows. Files are relative to the board's page.
 * - `live`: a page at a public address, framed as it is.
 * - `draft`: a draft's HTML, copied.
 * - `image`: a picture taken when the board was published, of a page nobody else can reach or one that refuses a frame.
 *   `elements` is a file of what was on the page and how it was styled, to inspect the picture by.
 * - `none`: nothing could be shown, and why.
 *
 * Any of them can carry a `note`: a sentence on how what's shown differs from the screen on the canvas, for the screen's
 * label. A variant's says it shows the page without the variant's edits, which are never published.
 */
export type ScreenSource = (
  | { kind: 'live'; url: string }
  | { kind: 'draft'; file: string }
  | { kind: 'image'; file: string; capturedAt: string; width: number; height: number; elements?: string }
  | { kind: 'none'; why: string }
) & { note?: string };

/** Where a thread's pin sat on a screen when the board was published, in the screen's px from its top left. */
export interface PublishedPin {
  thread: string;
  screen: string;
  x: number;
  y: number;
}

/**
 * A document with a card on the board: its whole file, frontmatter included, so its title and the pages it's about
 * are worked out from the text by `parseDoc` and `docTitle` as the canvas does, and never taken from the data.
 * `title` and `about` are written for whoever reads the file; the viewer reads them again from `text`.
 */
export interface PublishedDoc {
  title: string;
  about: string[];
  text: string;
}

const MAX_WHY = 500;
const MAX_NOTE = 300;
const MAX_URL = 4096;
/** The furthest anything on a published board may be, and the longest it may be. */
export const MAX_SIDE = 100_000;
/**
 * All the documents' text on one board, in characters. Each may hold `MAX_DOC` and a board may carry 200, but a forged
 * board.json shouldn't have the viewer hold 40 MB of text; the publisher stops at the same total.
 */
export const MAX_PUBLISHED_DOCS_TEXT = 2_000_000;

const FILES: Record<'draft' | 'image' | 'elements', RegExp> = {
  draft: /^drafts\/[a-z0-9-]{1,60}\.html$/,
  image: /^shots\/[\w-]{1,64}\.png$/,
  elements: /^shots\/[\w-]{1,64}\.json$/,
};
const REPOSITORY = /^https:\/\/github\.com\/[\w.-]{1,100}\/[\w.-]{1,100}$/;

const text = (v: unknown, max: number): v is string => typeof v === 'string' && v.length <= max;
const size = (v: unknown): v is number => typeof v === 'number' && Number.isFinite(v) && v > 0 && v <= MAX_SIDE;

/** An address a screen may frame: a web page, and nothing a browser would run in the board's own page. */
export function isPublicUrl(v: unknown): v is string {
  if (!text(v, MAX_URL) || !URL.canParse(v)) return false;
  const { protocol } = new URL(v);
  return protocol === 'https:' || protocol === 'http:';
}

/** The repository comments go to, if this names one on GitHub. */
export const isRepository = (v: unknown): v is string => typeof v === 'string' && REPOSITORY.test(v);

function parseImage(v: Record<string, unknown>): ScreenSource | null {
  if (!text(v.file, 100) || !FILES.image.test(v.file) || !text(v.capturedAt, 64)) return null;
  if (!size(v.width) || !size(v.height)) return null;
  const elements = text(v.elements, 100) && FILES.elements.test(v.elements) ? { elements: v.elements } : {};
  return { kind: 'image', file: v.file, capturedAt: v.capturedAt, width: v.width, height: v.height, ...elements };
}

/** A screen's source from untrusted JSON, with its note when it has one it can read; null when it isn't one. */
export function parseSource(v: unknown): ScreenSource | null {
  const source = parseKind(v);
  if (!source || !isObject(v) || !text(v.note, MAX_NOTE) || !v.note.trim()) return source;
  return { ...source, note: v.note.trim() };
}

function parseKind(v: unknown): ScreenSource | null {
  if (!isObject(v)) return null;
  if (v.kind === 'live') return isPublicUrl(v.url) ? { kind: 'live', url: v.url } : null;
  if (v.kind === 'draft') return text(v.file, 100) && FILES.draft.test(v.file) ? { kind: 'draft', file: v.file } : null;
  if (v.kind === 'image') return parseImage(v);
  return v.kind === 'none' && text(v.why, MAX_WHY) ? { kind: 'none', why: v.why } : null;
}

/** The box, in a screen's picture, of the element a line's end is on: the line is drawn to it. */
export interface PublishedEnd {
  line: string;
  which: 'from' | 'to';
  screen: string;
  x: number;
  y: number;
  width: number;
  height: number;
}

/** A document from untrusted JSON, with its title and pages read from its text; null when it isn't one. */
export function parsePublishedDoc(slug: string, v: unknown): PublishedDoc | null {
  if (!isObject(v) || !text(v.text, MAX_DOC)) return null;
  return { title: docTitle(slug, v.text), about: parseDoc(v.text).about, text: v.text };
}
