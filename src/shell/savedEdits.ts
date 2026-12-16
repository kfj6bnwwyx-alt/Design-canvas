// The edits made on the canvas, kept in the project's `.canvas/tracked-edits.json` through the server, so they are the
// same in every browser and shared through git like the board. Browser storage only holds what couldn't be sent as the
// page went (and, from before they lived in the project, what an earlier version kept there). Their statuses live on
// the server (`.canvas/edits.json`); here is the canvas's side: the changes, raw CSS values, group and choice. Page
// element ids don't survive a reload; anchors find the elements again.

import type { Edit } from '../shared/edit.ts';
import { isEdit } from '../shared/editParse.ts';
import { isObject, str } from '../shared/guards.ts';
import { isId } from '../shared/ids.ts';
import { isTokenName, tokenElementId } from '../shared/tokens.ts';
import { changeKey, type Pair, type TrackedEdit, type ValuePair } from './edits.ts';

export const EDITS_VERSION = 1;
const MAX_SAVED = 2_000_000;
const MAX_EDITS = 500;

const storageKey = (target: string) => `canvas:edits:${target}`;

/** The values an edit's changes went between, keeping only the well-formed ones. */
function parsePairs(values: Record<string, unknown>): Record<string, ValuePair> {
  const pairs: Record<string, ValuePair> = {};
  for (const [k, v] of Object.entries(values)) {
    if (!isObject(v) || !str(v.from, 500) || !str(v.to, 500)) continue;
    pairs[k] = { from: v.from, to: v.to, ...(isTokenName(v.fromToken) && { fromToken: v.fromToken }) };
  }
  return pairs;
}

/**
 * Whether a saved token edit hangs together: it belongs to no screen or group, is listed under its own token's id, and
 * holds the one pair of values its change goes between. What was edited by hand to disagree is dropped.
 */
function tokenAgrees(
  t: { frameId: string; elementId: string; group: string },
  edit: Edit,
  values: Record<string, Pair>,
) {
  const name = edit.token?.name;
  const change = edit.changes[0];
  // An element's edit never sits under a token's id, where a token's edit would be looked for.
  if (name === undefined) return !t.elementId.startsWith(tokenElementId(''));
  const pair = values[changeKey(name, null)];
  return (
    t.frameId === '' &&
    t.group === '' &&
    t.elementId === tokenElementId(name, edit.token?.selector) &&
    Object.keys(values).length === 1 &&
    pair?.from === change.from &&
    pair.to === change.to
  );
}

function parseSaved(t: unknown): TrackedEdit | null {
  if (!isObject(t) || !str(t.frameId, 64) || !str(t.elementId, 260) || !str(t.group, 64)) return null;
  if (!isEdit(t.edit) || !isObject(t.values)) return null;
  if (t.edit.thread !== undefined && !isId(t.edit.thread)) return null;
  const values = parsePairs(t.values);
  if (!tokenAgrees({ frameId: t.frameId, elementId: t.elementId, group: t.group }, t.edit, values)) return null;
  return {
    frameId: t.frameId,
    elementId: t.elementId,
    group: t.group,
    ...(t.notChosen === true && { notChosen: true as const }),
    edit: { ...t.edit, status: 'pending' },
    values,
  };
}

/** Saved edits from untrusted JSON; invalid ones are dropped one by one, an unknown version gives none. */
export function parseSavedEdits(data: unknown): TrackedEdit[] {
  if (!isObject(data) || data.version !== EDITS_VERSION || !Array.isArray(data.edits)) return [];
  const out = new Map<string, TrackedEdit>();
  for (const item of data.edits) {
    if (out.size === MAX_EDITS) break;
    const saved = parseSaved(item);
    if (saved && !out.has(saved.edit.id)) out.set(saved.edit.id, saved);
  }
  return [...out.values()];
}

const TRACKED_API = '/__canvas/api/edits/tracked';

/** What the browser held as the page went: its list of edits, and which of them the project had at the time. */
interface HeldEdits {
  edits: TrackedEdit[];
  /** The ids the project held when this list was last in step with it: one of them missing from `edits` was discarded. */
  known: string[];
}

/** What browser storage holds for the project: edits not sent as the page went, or kept there by an earlier version. Null when nothing. */
export function heldEdits(target: string): HeldEdits | null {
  try {
    const raw = localStorage.getItem(storageKey(target));
    if (!raw || raw.length > MAX_SAVED) return null;
    const data: unknown = JSON.parse(raw);
    if (!isObject(data) || data.version !== EDITS_VERSION || !Array.isArray(data.edits)) return null;
    const known = Array.isArray(data.known) ? data.known.filter((id): id is string => typeof id === 'string') : [];
    return { edits: parseSavedEdits(data), known };
  } catch {
    return null;
  }
}

/** The same limits loading applies: the newest edits, and nothing too big to read back. Null when it is too big. */
function savedText(edits: TrackedEdit[], known?: string[]): string | null {
  const json = JSON.stringify({ version: EDITS_VERSION, edits: edits.slice(-MAX_EDITS), ...(known && { known }) });
  return json.length <= MAX_SAVED ? json : null;
}

/** Hold the edits in browser storage: a request might not finish as the page goes. `known` is what the project had. */
export function holdEdits(target: string, edits: TrackedEdit[], known: TrackedEdit[] = []): void {
  try {
    const json = savedText(
      edits,
      known.map((k) => k.edit.id),
    );
    if (json) localStorage.setItem(storageKey(target), json);
  } catch {
    // private mode or full: only the project's copy remains
  }
}

export function releaseHeldEdits(target: string): void {
  try {
    localStorage.removeItem(storageKey(target));
  } catch {
    // unavailable storage held nothing
  }
}

/** The project's edits, from the server. None when it can't be reached or holds nothing readable. */
export async function fetchEdits(): Promise<TrackedEdit[]> {
  try {
    const res = await fetch(TRACKED_API);
    return res.ok ? parseSavedEdits(await res.json()) : [];
  } catch {
    return [];
  }
}

/** Save the edits in the project. Whether they landed. */
export async function sendEdits(edits: TrackedEdit[]): Promise<boolean> {
  const body = savedText(edits);
  if (!body) return false;
  try {
    const res = await fetch(TRACKED_API, { method: 'PUT', headers: { 'content-type': 'application/json' }, body });
    return res.ok;
  } catch {
    return false;
  }
}

/**
 * The project's edits with what the browser held on top: a held edit is the later word on the one it shares an id with,
 * and one the project had when the browser last was in step with it, but the browser no longer lists, was discarded
 * there (an empty list held is the whole discarding). What the project has besides was made elsewhere, and stays.
 */
export function withHeld(saved: TrackedEdit[], held: HeldEdits | null): TrackedEdit[] {
  if (!held) return saved;
  const ids = new Set(held.edits.map((h) => h.edit.id));
  const discarded = new Set(held.known.filter((id) => !ids.has(id)));
  return [...saved.filter((s) => !ids.has(s.edit.id) && !discarded.has(s.edit.id)), ...held.edits];
}
