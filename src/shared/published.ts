// A published board (SPEC.md phase 8): a board copied out as static files that any static host serves, for people
// who have only its address. `canvas publish` writes this shape to `board.json`, and the viewer, which trusts
// nothing it fetches, reads it back through `parsePublished`.

import { type Board, deviceOf } from '../shell/board.ts';
import { parseBoard } from '../shell/boardParse.ts';
import { parseThread, type Thread } from './comment.ts';
import { docTitle, isDocSlug, MAX_DOC, MAX_DOCS, parseDoc } from './docs.ts';
import { isObject } from './guards.ts';
import { isId } from './ids.ts';
import { type PublishedImages, parsePublishedImages } from './publishedImages.ts';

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

export interface PublishedBoard {
  version: typeof PUBLISHED_VERSION;
  title: string;
  /** ISO time. */
  publishedAt: string;
  board: Board;
  /** By screen id. A screen with none shows as `none`. */
  sources: Record<string, ScreenSource>;
  threads: Thread[];
  pins: PublishedPin[];
  /** Where lines' ends on elements were in each screen's picture. A board published before there were any has none. */
  ends: PublishedEnd[];
  /**
   * By slug, only for documents with a card on the board. A card whose document isn't here shows that it wasn't
   * published. A board published before there were documents has none.
   */
  docs: Record<string, PublishedDoc>;
  /**
   * The project's own images the documents show, by the path a document uses: the file beside the board. An image not
   * here shows as its alt text. A board published before images were carried has none.
   */
  images?: PublishedImages;
  /** The repository comments go to as issues, `https://github.com/owner/name`. */
  issues?: string;
}

const MAX_TITLE = 200;
const MAX_WHY = 500;
const MAX_NOTE = 300;
const MAX_URL = 4096;
const MAX_PINS = 5000;
const MAX_SIDE = 100_000;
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
const spot = (v: unknown): v is number => typeof v === 'number' && Number.isFinite(v) && Math.abs(v) <= MAX_SIDE;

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

const NOT_SHOWN: ScreenSource = { kind: 'none', why: 'This screen wasn’t published.' };

function parseSources(v: unknown, board: Board): Record<string, ScreenSource> {
  const given = isObject(v) ? v : {};
  return Object.fromEntries(board.frames.map((f) => [f.id, parseSource(given[f.id]) ?? NOT_SHOWN]));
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

export const MAX_ENDS = 2000;

function parseEndBox(v: unknown, board: Board): PublishedEnd | null {
  if (!isObject(v) || !isId(v.line) || !isId(v.screen)) return null;
  const which = v.which === 'from' || v.which === 'to' ? v.which : null;
  const end = which && board.connectors.find((c) => c.id === v.line)?.[which];
  // Only where the board says a line's end is: on that screen, on an element.
  if (!which || !end || !('item' in end) || end.item !== v.screen || !end.element) return null;
  if (!spot(v.x) || !spot(v.y) || !spot(v.width) || !spot(v.height) || v.width <= 0 || v.height <= 0) return null;
  return { line: v.line, which, screen: v.screen, x: v.x, y: v.y, width: v.width, height: v.height };
}

function parsePin(v: unknown, screens: Set<string>, threads: Set<string>): PublishedPin | null {
  if (!isObject(v) || !isId(v.thread) || !isId(v.screen) || !spot(v.x) || !spot(v.y)) return null;
  if (!screens.has(v.screen) || !threads.has(v.thread)) return null;
  return { thread: v.thread, screen: v.screen, x: v.x, y: v.y };
}

function parseThreads(v: unknown): Thread[] {
  const seen = new Set<string>();
  const out: Thread[] = [];
  for (const item of Array.isArray(v) ? v : []) {
    const thread = parseThread(item);
    if (!thread || seen.has(thread.id)) continue;
    seen.add(thread.id);
    // Asking Claude is something a running canvas does: a published board carries none of it.
    const { askedClaude: _, ...rest } = thread;
    out.push(rest);
  }
  return out;
}

/** A document from untrusted JSON, with its title and pages read from its text; null when it isn't one. */
export function parsePublishedDoc(slug: string, v: unknown): PublishedDoc | null {
  if (!isObject(v) || !text(v.text, MAX_DOC)) return null;
  return { title: docTitle(slug, v.text), about: parseDoc(v.text).about, text: v.text };
}

/** Whether an object has this key as its own, so `__proto__` or `constructor` never reads as a document. */
const own = (o: Record<string, unknown>, key: string) => Object.hasOwn(o, key);

/** The documents the board's cards show, in the cards' order, until the total of their text is reached. */
function parseDocs(v: unknown, board: Board): Record<string, PublishedDoc> {
  const given = isObject(v) ? v : {};
  const docs: Record<string, PublishedDoc> = {};
  let total = 0;
  for (const { slug } of (board.docs ?? []).slice(0, MAX_DOCS)) {
    if (!isDocSlug(slug) || !own(given, slug) || own(docs, slug)) continue;
    const doc = parsePublishedDoc(slug, given[slug]);
    if (!doc || total + doc.text.length > MAX_PUBLISHED_DOCS_TEXT) continue;
    total += doc.text.length;
    docs[slug] = doc;
  }
  return docs;
}

/** A published board from untrusted JSON. What can't be read is dropped piece by piece; null when no board is left. */
export function parsePublished(data: unknown): PublishedBoard | null {
  if (!isObject(data) || data.version !== PUBLISHED_VERSION) return null;
  const board = parseBoard(data.board);
  if (!board) return null;
  const threads = parseThreads(data.threads);
  const screens = new Set(board.frames.map((f) => f.id));
  const threadIds = new Set(threads.map((t) => t.id));
  const pins = (Array.isArray(data.pins) ? data.pins : [])
    .slice(0, MAX_PINS)
    .map((p) => parsePin(p, screens, threadIds))
    .filter((p): p is PublishedPin => !!p);
  return {
    version: PUBLISHED_VERSION,
    title: text(data.title, MAX_TITLE) && data.title.trim() ? data.title.trim() : 'Board',
    publishedAt: text(data.publishedAt, 64) ? data.publishedAt : '',
    board,
    sources: parseSources(data.sources, board),
    threads,
    pins,
    ends: (Array.isArray(data.ends) ? data.ends : [])
      .slice(0, MAX_ENDS)
      .map((e) => parseEndBox(e, board))
      .filter((e): e is PublishedEnd => !!e),
    docs: parseDocs(data.docs, board),
    images: parsePublishedImages(data.images),
    ...(isRepository(data.issues) && { issues: data.issues }),
  };
}

/** The size a screen is drawn at on a published board: its device's width, and its own height when it has one. */
export function screenSize(frame: Board['frames'][number]): { width: number; height: number } {
  const device = deviceOf(frame);
  return { width: device.width, height: frame.height ?? device.height };
}
