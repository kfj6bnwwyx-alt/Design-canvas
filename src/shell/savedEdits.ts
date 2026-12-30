// The edits made on the canvas, kept in the project's `.canvas/tracked-edits.json` through the server, so they are the
// same in every browser and shared through git like the board. Browser storage only holds what couldn't be sent as the
// page went (and, from before they lived in the project, what an earlier version kept there). Their statuses live on
// the server (`.canvas/edits.json`); here is the canvas's side: the changes, raw CSS values, group and choice. Page
// element ids don't survive a reload; anchors find the elements again.

import { withCleanReach } from '../shared/componentReach.ts';
import type { Edit } from '../shared/edit.ts';
import { isEdit } from '../shared/editParse.ts';
import { isObject, str } from '../shared/guards.ts';
import { isId } from '../shared/ids.ts';
import { isTokenName, tokenElementId } from '../shared/tokens.ts';
import { EDITS_VERSION, TRACKED_REVISION } from '../shared/trackedEdits.ts';
import { changeKey, type Pair, type TrackedEdit, type ValuePair } from './edits.ts';
import { mergeEdits } from './editsMerge.ts';

export { EDITS_VERSION };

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
    ...(t.putBack === true && { putBack: true as const }),
    ...(t.inLayer === true && { inLayer: true as const }),
    ...(t.reachDropped === true && { reachDropped: true as const }),
    edit: { ...withCleanReach(t.edit), status: 'pending' },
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
  /** Those edits themselves, for a merge with what the project has since. None from an earlier version, or too big to hold. */
  base?: TrackedEdit[];
}

/** What browser storage holds for the project: edits not sent as the page went, or kept there by an earlier version. Null when nothing. */
export function heldEdits(target: string): HeldEdits | null {
  try {
    const raw = localStorage.getItem(storageKey(target));
    if (!raw || raw.length > MAX_SAVED) return null;
    const data: unknown = JSON.parse(raw);
    if (!isObject(data) || data.version !== EDITS_VERSION || !Array.isArray(data.edits)) return null;
    const known = Array.isArray(data.known) ? data.known.filter((id): id is string => typeof id === 'string') : [];
    const base = Array.isArray(data.base) ? parseSavedEdits({ version: EDITS_VERSION, edits: data.base }) : undefined;
    return { edits: parseSavedEdits(data), known, ...(base && { base }) };
  } catch {
    return null;
  }
}

/** What a save of the list keeps: the newest edits, as many as loading takes. */
export const keptOf = (edits: TrackedEdit[]): TrackedEdit[] =>
  edits.length > MAX_EDITS ? edits.slice(-MAX_EDITS) : edits;

/** The same limits loading applies: the newest edits, and nothing too big to read back. Null when it is too big. */
function savedText(edits: TrackedEdit[], more: Record<string, unknown> = {}): string | null {
  const json = JSON.stringify({ version: EDITS_VERSION, edits: keptOf(edits), ...more });
  return json.length <= MAX_SAVED ? json : null;
}

/** Hold the edits in browser storage: a request might not finish as the page goes. `known` is what the project had. */
export function holdEdits(target: string, edits: TrackedEdit[], known: TrackedEdit[] = []): void {
  try {
    const ids = known.map((k) => k.edit.id);
    const json = savedText(edits, { known: ids, base: known }) ?? savedText(edits, { known: ids });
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

/** The project's edits, and the revision they are: what a save built on them says it was. */
export interface ProjectEdits {
  edits: TrackedEdit[];
  revision: string | null;
}

/** The project's edits, from the server; null when it can't be reached. None when it holds nothing readable. */
export async function fetchEdits(): Promise<ProjectEdits | null> {
  try {
    const res = await fetch(TRACKED_API);
    if (!res.ok) return null;
    return { edits: parseSavedEdits(await res.json()), revision: res.headers.get(TRACKED_REVISION) };
  } catch {
    return null;
  }
}

/** What a save came to: kept, held back because the project's edits aren't the ones it was built on, or not landed. */
type SaveOutcome = { kind: 'kept'; revision: string | null } | { kind: 'behind' } | { kind: 'failed' };

/** Save the edits in the project, over the ones at revision `base`. */
export async function sendEdits(edits: TrackedEdit[], base: string | null): Promise<SaveOutcome> {
  const body = savedText(edits, { base });
  if (!body) return { kind: 'failed' };
  try {
    const res = await fetch(TRACKED_API, { method: 'PUT', headers: { 'content-type': 'application/json' }, body });
    if (res.status === 409) return { kind: 'behind' };
    if (!res.ok) return { kind: 'failed' };
    const { revision } = (await res.json()) as { revision?: unknown };
    return { kind: 'kept', revision: typeof revision === 'string' ? revision : null };
  } catch {
    return { kind: 'failed' };
  }
}

/**
 * The project's edits with what the browser held on top, merged from the list the project had when the browser last was
 * in step with it. Without that list (held by an earlier version): a held edit is the later word on the one it shares an
 * id with, and one the project had that the browser no longer lists was discarded there (an empty list held is the whole
 * discarding). What the project has besides was made elsewhere, and stays.
 */
export function withHeld(saved: TrackedEdit[], held: HeldEdits | null): TrackedEdit[] {
  if (!held) return saved;
  // Which were sent to Claude isn't known yet as the page loads, so none is put together with another.
  if (held.base) return mergeEdits(held.base, held.edits, saved, { isSent: () => true });
  const ids = new Set(held.edits.map((h) => h.edit.id));
  const discarded = new Set(held.known.filter((id) => !ids.has(id)));
  return [...saved.filter((s) => !ids.has(s.edit.id) && !discarded.has(s.edit.id)), ...held.edits];
}
