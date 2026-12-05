// A last-seen snapshot of a screen (SPEC.md, "Last-seen snapshots"): its page's DOM as it last showed, written out as
// one HTML file with no scripts in it, so that a board is still worth opening while the app's dev server is down. The
// inspector takes it, the shell sends it on, the server keeps it in `.canvas/snapshots/` (out of git) and serves it on
// the drafts' origin with nothing in it able to run.

import { CANVAS_FOLDER } from './drafts.ts';
import { isObject } from './guards.ts';
import { isId } from './ids.ts';
import { isPath, withoutHash } from './paths.ts';

/** Where a snapshot is served, on the drafts' origin. */
export const SNAPSHOT_BASE = '/__canvas-snapshot/';
export const SNAPSHOT_FOLDER = `${CANVAS_FOLDER}/snapshots`;

/** The most one snapshot may hold, in characters: the page, its stylesheets and the images inlined in it. */
export const MAX_SNAPSHOT = 4_000_000;
/** Of that, what images inlined as data may take. The rest stay links, which load again once the app is up. */
export const MAX_SNAPSHOT_IMAGES = 1_500_000;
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
}

/** What the shell sends the server for a screen. */
export interface SnapshotUpload {
  page: string;
  width: number;
  html: string;
  scrollY: number;
}

export const snapshotPage = (id: string) => `${SNAPSHOT_BASE}${id}`;

/** The id of the mark at the spot the page was scrolled to: a snapshot opens at `#` this. */
export const SCROLL_MARK = 'canvas-last-seen';

/** How the shell and server match a screen to its snapshot: its page, without the #hash, at its width. */
export const snapshotMatch = (page: string, width: number) => `${width} ${withoutHash(page)}`;

/** The snapshot an address is for, or null. */
export function snapshotId(url: string): string | null {
  if (!url.startsWith(SNAPSHOT_BASE)) return null;
  const id = url.slice(SNAPSHOT_BASE.length).split(/[?#]/)[0];
  return isId(id) ? id : null;
}

const scroll = (v: unknown): v is number => typeof v === 'number' && Number.isFinite(v) && v >= 0 && v <= 1_000_000;
const width = (v: unknown): v is number => Number.isInteger(v) && (v as number) >= 100 && (v as number) <= 10_000;
const page = (v: unknown): v is string => isPath(v);

/** A snapshot as the shell may send it, or null: it came from a page, which can say anything. */
export function parseSnapshotUpload(v: unknown): SnapshotUpload | null {
  if (!isObject(v)) return null;
  if (!page(v.page) || !width(v.width) || !scroll(v.scrollY)) return null;
  if (typeof v.html !== 'string' || !v.html || v.html.length > MAX_SNAPSHOT) return null;
  return { page: withoutHash(v.page), width: v.width, html: v.html, scrollY: Math.round(v.scrollY) };
}

/** One entry of the server's list, or null. */
export function parseSnapshotInfo(v: unknown): SnapshotInfo | null {
  if (!isObject(v)) return null;
  const { id, takenAt, scrollY } = v;
  if (!isId(id) || !page(v.page) || !width(v.width) || !scroll(scrollY)) return null;
  if (typeof takenAt !== 'number' || !Number.isFinite(takenAt)) return null;
  return { id, page: v.page, width: v.width, takenAt, scrollY };
}
