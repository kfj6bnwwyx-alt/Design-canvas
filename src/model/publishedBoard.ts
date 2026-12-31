// A published board (SPEC.md phase 8): a board copied out as static files that any static host serves, for people
// who have only its address. `canvas publish` writes this shape to `board.json`, and the viewer, which trusts
// nothing it fetches, reads it back through `parsePublished`.

import { parseThread, type Thread } from '../shared/comment.ts';
import { isDocSlug, MAX_DOCS } from '../shared/docs.ts';
import { isObject, str } from '../shared/guards.ts';
import { isId } from '../shared/ids.ts';
import {
  isRepository,
  MAX_PUBLISHED_DOCS_TEXT,
  MAX_SIDE,
  PUBLISHED_VERSION,
  type PublishedDoc,
  type PublishedEnd,
  type PublishedPin,
  parsePublishedDoc,
  parseSource,
  type ScreenSource,
} from '../shared/published.ts';
import { type PublishedImages, parsePublishedImages } from '../shared/publishedImages.ts';
import { type Board, deviceOf } from './board.ts';
import { parseBoard } from './boardParse.ts';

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
const MAX_PINS = 5000;

const spot = (v: unknown): v is number => typeof v === 'number' && Number.isFinite(v) && Math.abs(v) <= MAX_SIDE;

const NOT_SHOWN: ScreenSource = { kind: 'none', why: 'This screen wasn’t published.' };

function parseSources(v: unknown, board: Board): Record<string, ScreenSource> {
  const given = isObject(v) ? v : {};
  return Object.fromEntries(board.frames.map((f) => [f.id, parseSource(given[f.id]) ?? NOT_SHOWN]));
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
    title: str(data.title, MAX_TITLE) && data.title.trim() ? data.title.trim() : 'Board',
    publishedAt: str(data.publishedAt, 64) ? data.publishedAt : '',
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
