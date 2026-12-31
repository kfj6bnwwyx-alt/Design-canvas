// A last-seen snapshot of a screen (SPEC.md, "Last-seen snapshots"): its page's DOM as it last showed, written out as
// one HTML file with no scripts in it, so that a board is still worth opening while the app's dev server is down. The
// inspector takes it, the shell sends it on, the server keeps it in `.canvas/snapshots/` (out of git) and serves it on
// the drafts' origin with nothing in it able to run.

import { CANVAS_FOLDER } from './drafts.ts';
import { isObject } from './guards.ts';
import { isId } from './ids.ts';
import { isPath, pageKey } from './paths.ts';
import { parsePrivateSelectors } from './privateSelectors.ts';

/** Where a snapshot is served, on the drafts' origin. */
export const SNAPSHOT_BASE = '/__canvas-snapshot/';
export const SNAPSHOT_FOLDER = `${CANVAS_FOLDER}/snapshots`;

/** The most one snapshot may hold, in bytes as UTF-8, as it is on disk: the page, its stylesheets and inlined images. */
export const MAX_SNAPSHOT = 4_000_000;
/**
 * The most a screen's snapshots are put off once its page is still, each screen by a moment of its own, so a board's
 * screens, which load together, don't all write theirs out at once (src/shell/snapshotDelay.ts).
 */
export const SNAPSHOT_SPREAD = 4000;
/** The most for a screen with none sent in the last 20 s, which may be reloading too often to wait the whole spread. */
export const OVERDUE_SPREAD = 1000;

/** A snapshot's size as `MAX_SNAPSHOT` counts it. A character can take up to three bytes, so its length isn't it. */
export function snapshotBytes(html: string): number {
  // Only past a third of the cap can it be past the cap: most pages are counted without encoding them.
  return html.length * 3 <= MAX_SNAPSHOT ? html.length : new TextEncoder().encode(html).length;
}
/** Of that, what images inlined as data may take. The rest stay links, which load again once the app is up. */
export const MAX_SNAPSHOT_IMAGES = 1_500_000;
/**
 * The status a snapshot carries when the page's own requests failed (src/inspector/requestWatch.ts): 424, Failed
 * Dependency. The server treats it as any 4xx: kept where there's no good snapshot, never over one.
 */
export const REQUESTS_FAILED = 424;
/** And what the fonts the page uses may take, as data, the smallest faces first: a face past it stays a link. */
export const MAX_SNAPSHOT_FONTS = 600_000;
/** What the rules of the page's other faces may take, in characters: kept beside a snapshot for drafts made of the page. */
export const MAX_SNAPSHOT_FACES = 60_000;
/** Whether it is rules of fonts and nothing else, which is all that may be put in a draft's stylesheet unread. */
export const isFaceRules = (v: unknown): v is string =>
  typeof v === 'string' &&
  v.length > 0 &&
  v.length <= MAX_SNAPSHOT_FACES &&
  !v.includes('<') &&
  /^(?:\s*@font-face\s*\{(?:[^{}"']|"[^"{}]*"|'[^'{}]*')*\})+\s*$/.test(v);
/** One image bigger than this stays a link: it would take the room of many. */
export const MAX_SNAPSHOT_IMAGE = 400_000;
/** A page with more elements than this isn't kept: writing it out would hold the page up, and serving it the canvas. */
export const MAX_SNAPSHOT_ELEMENTS = 12_000;
/** How many one board keeps: 50 screens at a few widths, with room for pages they've been to. The oldest go first. */
export const MAX_SNAPSHOTS_COUNT = 300;
/** What all of one board's snapshots may take on disk; the oldest go first. */
export const MAX_SNAPSHOTS_TOTAL = 96_000_000;

/**
 * What the server knows of a snapshot, without its page. A snapshot is of a page at a width, not of one screen: a
 * board nobody has changed isn't saved, so its screens get new ids on every load, and screens showing the same page
 * at the same width (duplicates, variants, whose previews a snapshot leaves out anyway) look the same.
 */
export interface SnapshotInfo {
  /** Its name on disk and in its address, made by the server from `page` and `width` (`snapshotKey`). */
  id: string;
  /** The page it shows, without its #hash. */
  page: string;
  /** The width of the screens it was taken in. */
  width: number;
  /** When it was taken, by the server's clock, in ms since the epoch. */
  takenAt: number;
  /** How far down the page was scrolled. */
  scrollY: number;
  /** The error status the page was served with (a designed 404), when it was one. */
  status?: number;
  /** The project's selectors it was written leaving out (privateSelectors.ts), when there were any. */
  leftOut?: string[];
  /** How large its page is, in bytes, as the server has it on disk. */
  size?: number;
  /** How many elements its page has, as its inspector counted them: a small page can still be heavy to draw. */
  elements?: number;
  /** Set when it was drawn sharper for a zoomed board: the hash of the plain copy it was drawn over (sharpSnapshot.ts). */
  plain?: string;
  /** Its pictures are drawn for a zoomed board. */
  sharp?: true;
}

/** What the shell sends the server for a screen. */
export interface SnapshotUpload {
  page: string;
  width: number;
  html: string;
  scrollY: number;
  /** The status the screen says its page was loaded with: only ever made worse by, never better than, the server's own. */
  status?: number;
  /** The project's selectors the page was written leaving out. */
  leftOut?: string[];
  /** How many elements the page has. */
  elements?: number;
  /** The rules of the page's fonts that nothing on it uses, for a draft made of it (`isFaceRules`). */
  faces?: string;
  /** Its pictures were drawn for a zoomed board. */
  sharp?: true;
}

export const snapshotPage = (id: string) => `${SNAPSHOT_BASE}${id}`;

/** The id of the mark at the spot the page was scrolled to: a snapshot opens at `#` this. */
export const SCROLL_MARK = 'canvas-last-seen';

/** How the shell and server match a screen to its snapshot: its page (a #/route is one, an #anchor isn't) at its width. */
export const snapshotMatch = (page: string, width: number) => `${width} ${pageKey(page)}`;

/** The snapshot an address is for, or null. */
export function snapshotId(url: string): string | null {
  if (!url.startsWith(SNAPSHOT_BASE)) return null;
  const id = url.slice(SNAPSHOT_BASE.length).split(/[?#]/)[0];
  return isId(id) ? id : null;
}

const scroll = (v: unknown): v is number => typeof v === 'number' && Number.isFinite(v) && v >= 0 && v <= 1_000_000;
const width = (v: unknown): v is number => Number.isInteger(v) && (v as number) >= 100 && (v as number) <= 10_000;
const page = (v: unknown): v is string => isPath(v);
const httpStatus = (v: unknown): v is number => Number.isInteger(v) && (v as number) >= 100 && (v as number) < 600;

const isCount = (v: unknown): v is number => Number.isSafeInteger(v) && (v as number) >= 0;

/** The selectors it says it left out, if they read right: without them it counts as having left out none. */
function withLeftOut<T extends { leftOut?: string[] }>(to: T, v: unknown): T {
  const leftOut = parsePrivateSelectors(v);
  return leftOut?.length ? { ...to, leftOut } : to;
}

/** A snapshot as the shell may send it, or null: it came from a page, which can say anything. */
export function parseSnapshotUpload(v: unknown): SnapshotUpload | null {
  if (!isObject(v)) return null;
  if (!page(v.page) || !width(v.width) || !scroll(v.scrollY)) return null;
  if (typeof v.html !== 'string' || !v.html || snapshotBytes(v.html) > MAX_SNAPSHOT) return null;
  const upload: SnapshotUpload = {
    page: pageKey(v.page),
    width: v.width,
    html: v.html,
    scrollY: Math.round(v.scrollY),
  };
  if (httpStatus(v.status)) upload.status = v.status;
  if (isCount(v.elements)) upload.elements = v.elements;
  if (isFaceRules(v.faces)) upload.faces = v.faces;
  if (v.sharp === true) upload.sharp = true;
  return withLeftOut(upload, v.leftOut);
}

/** One entry of the server's list, or null. */
export function parseSnapshotInfo(v: unknown): SnapshotInfo | null {
  if (!isObject(v)) return null;
  const { id, takenAt, scrollY } = v;
  if (!isId(id) || !page(v.page) || !width(v.width) || !scroll(scrollY)) return null;
  if (typeof takenAt !== 'number' || !Number.isFinite(takenAt)) return null;
  const info: SnapshotInfo = { id, page: v.page, width: v.width, takenAt, scrollY };
  if (Number.isInteger(v.status) && (v.status as number) >= 400 && (v.status as number) < 600)
    info.status = v.status as number;
  if (isCount(v.size)) info.size = v.size;
  if (isCount(v.elements)) info.elements = v.elements;
  if (typeof v.plain === 'string' && /^[0-9a-f]{64}$/.test(v.plain)) info.plain = v.plain;
  if (v.sharp === true) info.sharp = true;
  return withLeftOut(info, v.leftOut);
}
