// How something Claude asked the open canvas to do came out (propose_variant, suggest_edits). The tools wait for this, so
// that they can say what really happened instead of only that the request went out.

import { isPath } from './paths.ts';

export interface ShellOutcome {
  /** Why nothing could be done. */
  error?: string;
  /** Selectors no element was found for, so their changes were left out. */
  skipped?: string[];
  /** What was made, when the tool has one thing to name: a line's id. */
  id?: string;
  /** A screen was asked for that the board already had: it was reloaded and renamed, not added. */
  existed?: boolean;
  /** A screen added whose page sent it to another address (a redirect): where it is now, and the other screens that show that page at its size. */
  movedTo?: MovedTo;
  /** A note asked for at a spot that was taken: where it went instead, as an offset from the same screen corner. */
  placedAt?: { x: number; y: number };
}

export interface MovedTo {
  page: string;
  sharedWith: string[];
}

export interface OutcomeReport extends ShellOutcome {
  requestId: string;
}

const isOffset = (v: unknown): v is { x: number; y: number } =>
  typeof v === 'object' &&
  v !== null &&
  Number.isFinite((v as { x: unknown }).x) &&
  Number.isFinite((v as { y: unknown }).y);

const MAX_NAMES = 20;
const MAX_NAME = 100;

/** Where an added screen ended up, from untrusted JSON: a path on the app and the names of the screens that share it. */
function parseMovedTo(data: unknown): MovedTo | null {
  if (typeof data !== 'object' || data === null) return null;
  const { page, sharedWith } = data as Record<string, unknown>;
  if (!isPath(page) || !Array.isArray(sharedWith)) return null;
  const names = sharedWith.filter((n): n is string => typeof n === 'string' && n.length <= MAX_NAME);
  return { page, sharedWith: names.slice(0, MAX_NAMES) };
}

/** A report from untrusted JSON (the shell's POST body), or null. */
export function parseOutcomeReport(data: unknown): OutcomeReport | null {
  if (typeof data !== 'object' || data === null) return null;
  const { requestId, error, skipped, id, existed, placedAt, movedTo } = data as Record<string, unknown>;
  const moved = parseMovedTo(movedTo);
  if (typeof requestId !== 'string') return null;
  return {
    requestId,
    ...(typeof error === 'string' && { error }),
    ...(existed === true && { existed }),
    ...(moved && { movedTo: moved }),
    ...(isOffset(placedAt) && { placedAt: { x: placedAt.x, y: placedAt.y } }),
    ...(typeof id === 'string' && id.length <= 64 && { id }),
    ...(Array.isArray(skipped) && { skipped: skipped.filter((s): s is string => typeof s === 'string') }),
  };
}
