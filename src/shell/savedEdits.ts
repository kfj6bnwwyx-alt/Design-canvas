// The edits made on the canvas, kept in the project's `.canvas/tracked-edits.json` through the server, so they are the
// same in every browser and shared through git like the board. Browser storage only holds what couldn't be sent as the
// page went (and, from before they lived in the project, what an earlier version kept there). Their statuses live on
// the server (`.canvas/edits.json`); here is the canvas's side: the changes, raw CSS values, group and choice. Page
// element ids don't survive a reload; anchors find the elements again.

import type { TrackedEdit } from '../model/edits.ts';
import { type HeldEdits, keptOf, parseSavedEdits } from '../model/savedEditsParse.ts';
import { isObject } from '../shared/guards.ts';
import { EDITS_VERSION, TRACKED_REVISION } from '../shared/trackedEdits.ts';
import { acting } from './pageKey.ts';

const MAX_SAVED = 2_000_000;

const storageKey = (target: string) => `canvas:edits:${target}`;

const TRACKED_API = '/__canvas/api/edits/tracked';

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
    const res = await acting(TRACKED_API);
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
