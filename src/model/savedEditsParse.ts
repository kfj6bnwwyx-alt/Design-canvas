// The edits made on the canvas as they are saved (`savedEdits.ts`), and reading them back: the file may be edited by hand,
// from an older version or merged by git, so nothing in it is trusted.

import { withCleanReach } from '../shared/componentReach.ts';
import type { Edit } from '../shared/edit.ts';
import { isEdit } from '../shared/editParse.ts';
import { isObject, str } from '../shared/guards.ts';
import { isId } from '../shared/ids.ts';
import { isTokenName, tokenElementId } from '../shared/tokens.ts';
import { EDITS_VERSION } from '../shared/trackedEdits.ts';
import { parseCornerTokens } from './cornerTokens.ts';
import { changeKey, type Pair, type TrackedEdit, type ValuePair } from './edits.ts';
import { mergeEdits } from './editsMerge.ts';

export { EDITS_VERSION };

const MAX_EDITS = 500;

/** The values an edit's changes went between, keeping only the well-formed ones. */
function parsePairs(values: Record<string, unknown>): Record<string, ValuePair> {
  const pairs: Record<string, ValuePair> = {};
  for (const [k, v] of Object.entries(values)) {
    if (!isObject(v) || !str(v.from, 500) || !str(v.to, 500)) continue;
    const fromCorners = parseCornerTokens(v.fromCorners);
    pairs[k] = {
      from: v.from,
      to: v.to,
      ...(isTokenName(v.fromToken) && { fromToken: v.fromToken }),
      ...(fromCorners && { fromCorners }),
    };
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

/** What a save of the list keeps: the newest edits, as many as loading takes. */
export const keptOf = (edits: TrackedEdit[]): TrackedEdit[] =>
  edits.length > MAX_EDITS ? edits.slice(-MAX_EDITS) : edits;

/** What the browser held as the page went: its list of edits, and which of them the project had at the time. */
export interface HeldEdits {
  edits: TrackedEdit[];
  /** The ids the project held when this list was last in step with it: one of them missing from `edits` was discarded. */
  known: string[];
  /** Those edits themselves, for a merge with what the project has since. None from an earlier version, or too big to hold. */
  base?: TrackedEdit[];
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
