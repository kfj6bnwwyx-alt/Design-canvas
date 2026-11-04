// Edits saved in the browser per target app (docs/plan-comments.md phase A),
// beside the board, so a reload keeps them. Their statuses live on the server
// (.canvas/edits.json); here is the canvas's side: the changes, raw CSS values,
// group and choice. Page element ids don't survive a reload; anchors find the
// elements again.

import { isEdit } from '../shared/editParse.ts';
import { isObject } from '../shared/guards.ts';
import { isId } from '../shared/ids.ts';
import type { Pair, TrackedEdit } from './edits.ts';

export const EDITS_VERSION = 1;
const MAX_SAVED = 2_000_000;
const MAX_EDITS = 500;

const storageKey = (target: string) => `canvas:edits:${target}`;

const str = (v: unknown, max = 10_000): v is string => typeof v === 'string' && v.length <= max;

/** The values an edit's changes went between, keeping only the well-formed ones. */
function parsePairs(values: Record<string, unknown>): Record<string, Pair> {
  const pairs: Record<string, Pair> = {};
  for (const [k, v] of Object.entries(values)) {
    if (isObject(v) && str(v.from, 500) && str(v.to, 500)) pairs[k] = { from: v.from, to: v.to };
  }
  return pairs;
}

function parseSaved(t: unknown): TrackedEdit | null {
  if (!isObject(t) || !str(t.frameId, 64) || !str(t.elementId, 200) || !str(t.group, 64)) return null;
  if (!isEdit(t.edit) || !isObject(t.values)) return null;
  if (t.edit.thread !== undefined && !isId(t.edit.thread)) return null;
  return {
    frameId: t.frameId,
    elementId: t.elementId,
    group: t.group,
    ...(t.notChosen === true && { notChosen: true as const }),
    edit: { ...t.edit, status: 'pending' },
    values: parsePairs(t.values),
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

export function loadEdits(target: string): TrackedEdit[] {
  try {
    const raw = localStorage.getItem(storageKey(target));
    if (raw && raw.length <= MAX_SAVED) return parseSavedEdits(JSON.parse(raw));
  } catch {
    // unavailable or corrupt storage: start with none
  }
  return [];
}

export function saveEdits(target: string, edits: TrackedEdit[]): void {
  try {
    if (!edits.length) {
      localStorage.removeItem(storageKey(target));
      return;
    }
    // The same limits loading applies: the newest edits, and nothing too big to read back.
    const json = JSON.stringify({ version: EDITS_VERSION, edits: edits.slice(-MAX_EDITS) });
    if (json.length <= MAX_SAVED) localStorage.setItem(storageKey(target), json);
  } catch {
    // private mode or full: edits just won't survive a reload
  }
}
