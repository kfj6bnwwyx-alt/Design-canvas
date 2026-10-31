// Edits saved in the browser per target app (docs/plan-comments.md phase A),
// beside the board, so a reload keeps them. Their statuses live on the server
// (.canvas/edits.json); here is the canvas's side: the changes, raw CSS values,
// group and choice. Page element ids don't survive a reload; anchors find the
// elements again.

import type { Change, Edit } from '../shared/edit.ts';
import type { Pair, TrackedEdit } from './edits.ts';

export const EDITS_VERSION = 1;
const MAX_SAVED = 2_000_000;
const MAX_EDITS = 500;
const ID = /^[\w~-]{1,200}$/;

const storageKey = (target: string) => `canvas:edits:${target}`;

const isObject = (v: unknown): v is Record<string, unknown> => typeof v === 'object' && v !== null && !Array.isArray(v);
const str = (v: unknown, max = 10_000): v is string => typeof v === 'string' && v.length <= max;

function isChange(c: unknown): c is Change {
  return (
    isObject(c) &&
    str(c.prop, 64) &&
    str(c.from, 500) &&
    str(c.to, 500) &&
    (c.breakpoint === undefined || str(c.breakpoint, 64)) &&
    (c.media === undefined || str(c.media, 200)) &&
    (c.offScale === undefined || c.offScale === true)
  );
}

function isEdit(e: unknown): e is Edit {
  if (!isObject(e) || !isObject(e.element) || !Array.isArray(e.changes)) return false;
  const el = e.element;
  return (
    str(e.id, 64) &&
    ID.test(e.id) &&
    str(el.page, 2048) &&
    str(el.selector, 2000) &&
    str(el.classes) &&
    str(el.text) &&
    str(el.html) &&
    e.changes.length > 0 &&
    e.changes.length <= 50 &&
    e.changes.every(isChange) &&
    (e.thread === undefined || (str(e.thread, 64) && ID.test(e.thread)))
  );
}

/** Saved edits from untrusted JSON; invalid ones are dropped one by one, an unknown version gives none. */
export function parseSavedEdits(data: unknown): TrackedEdit[] {
  if (!isObject(data) || data.version !== EDITS_VERSION || !Array.isArray(data.edits)) return [];
  const out: TrackedEdit[] = [];
  const seen = new Set<string>();
  for (const t of data.edits) {
    if (out.length === MAX_EDITS) break;
    if (!isObject(t) || !str(t.frameId, 64) || !str(t.elementId, 200) || !str(t.group, 64) || !isEdit(t.edit)) continue;
    if (!isObject(t.values) || seen.has(t.edit.id)) continue;
    const values: Record<string, Pair> = {};
    for (const [k, v] of Object.entries(t.values)) {
      if (isObject(v) && str(v.from, 500) && str(v.to, 500)) values[k] = { from: v.from, to: v.to };
    }
    seen.add(t.edit.id);
    out.push({
      frameId: t.frameId,
      elementId: t.elementId,
      group: t.group,
      ...(t.notChosen === true && { notChosen: true as const }),
      edit: { ...t.edit, status: 'pending' },
      values,
    });
  }
  return out;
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
