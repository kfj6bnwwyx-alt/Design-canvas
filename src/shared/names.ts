// Readable names for screens and elements, shared by the shell (which makes
// them) and the MCP server (which resolves them for Claude).

import { parseRecordedUnder, type RecordedUnder } from './privateSelectors.ts';
import { isRoutePattern } from './routePatterns.ts';

/** A named thing on the canvas. */
export interface NamedThing extends RecordedUnder {
  name: string;
  kind: 'screen' | 'element';
  page: string;
  device: string;
  /** The screen it's in (absent for an edit whose screen was deleted). */
  frameId?: string;
  selector?: string;
  text?: string;
  /** A screen someone marked ready for dev. */
  ready?: boolean;
  /** A variant of a screen, which remove_screen leaves. */
  variant?: boolean;
  /** A screen's height on the board now, in px: the one its page was fitted to, else the one set, else its device's. */
  height?: number;
  /** A screen shown with others at other sizes: its set's number (from 1), the same for every screen of the set. */
  set?: number;
  /** The param route a screen's page is on (`/orders/:id`), whose addresses share their edits. */
  route?: string;
  /** The edit on this element, if there is one. */
  editId?: string;
}

/** The most sets of sizes a report numbers: one to a screen at most. */
export const MAX_SIZE_SETS = 1000;

/** The set number a report says, if it is one. */
const setOf = (v: unknown): number | undefined =>
  typeof v === 'number' && Number.isInteger(v) && v >= 1 && v <= MAX_SIZE_SETS ? v : undefined;

/** The tallest a screen's height is read as: past it, none is kept. */
export const MAX_NAMED_HEIGHT = 100_000;

/** The height a report says, if it is one. */
const heightOf = (v: unknown): number | undefined =>
  typeof v === 'number' && Number.isFinite(v) && v > 0 && v <= MAX_NAMED_HEIGHT ? Math.round(v) : undefined;

/** A name from untrusted JSON, or null; its height, set and route are kept only when they're ones a screen could have. */
function parseNamed(n: unknown): NamedThing | null {
  if (typeof n !== 'object' || n === null) return null;
  const t = n as NamedThing;
  const ok = typeof t.name === 'string' && (t.kind === 'screen' || t.kind === 'element');
  if (!ok || typeof t.page !== 'string' || typeof t.device !== 'string') return null;
  const { height: reported, set: reportedSet, route: reportedRoute, leftOut: _, ...rest } = t;
  const height = t.kind === 'screen' ? heightOf(reported) : undefined;
  const set = t.kind === 'screen' ? setOf(reportedSet) : undefined;
  const route = t.kind === 'screen' && isRoutePattern(reportedRoute) ? reportedRoute : undefined;
  return {
    ...rest,
    ...parseRecordedUnder({ leftOut: t.leftOut }),
    ...(height !== undefined && { height }),
    ...(set !== undefined && { set }),
    ...(route !== undefined && { route }),
  };
}

const norm = (s: string) => s.toLowerCase().replace(/\s+/g, ' ').trim();

/**
 * What a pasted name points at: an exact match (ignoring case and spacing),
 * else the names that contain it, best first (up to five).
 */
export function resolveName(names: NamedThing[], query: string): { match: NamedThing } | { candidates: NamedThing[] } {
  const q = norm(query);
  const exact = names.find((n) => norm(n.name) === q);
  if (exact) return { match: exact };
  const parts = q.split(' · ').filter(Boolean);
  const scored = names
    .map((n) => ({ n, score: parts.filter((p) => norm(n.name).includes(p)).length }))
    .filter((x) => x.score > 0)
    .sort((a, b) => b.score - a.score);
  return { candidates: scored.slice(0, 5).map((x) => x.n) };
}

/** Names from untrusted JSON (the shell's POST body). */
export function parseNames(data: unknown): NamedThing[] {
  const list = typeof data === 'object' && data !== null ? (data as { names?: unknown }).names : null;
  if (!Array.isArray(list)) return [];
  return list
    .map(parseNamed)
    .filter((n): n is NamedThing => n !== null)
    .slice(0, 1000);
}
