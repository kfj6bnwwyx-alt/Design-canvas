// How something Claude asked the open canvas to do came out (propose_variant, suggest_edits). The tools wait for this, so
// that they can say what really happened instead of only that the request went out.

export interface ShellOutcome {
  /** Why nothing could be done. */
  error?: string;
  /** Selectors no element was found for, so their changes were left out. */
  skipped?: string[];
  /** What was made, when the tool has one thing to name: a line's id. */
  id?: string;
  /** A screen was asked for that the board already had: it was reloaded and renamed, not added. */
  existed?: boolean;
  /** A note asked for at a spot that was taken: where it went instead, as an offset from the same screen corner. */
  placedAt?: { x: number; y: number };
}

export interface OutcomeReport extends ShellOutcome {
  requestId: string;
}

const isOffset = (v: unknown): v is { x: number; y: number } =>
  typeof v === 'object' &&
  v !== null &&
  Number.isFinite((v as { x: unknown }).x) &&
  Number.isFinite((v as { y: unknown }).y);

/** A report from untrusted JSON (the shell's POST body), or null. */
export function parseOutcomeReport(data: unknown): OutcomeReport | null {
  if (typeof data !== 'object' || data === null) return null;
  const { requestId, error, skipped, id, existed, placedAt } = data as Record<string, unknown>;
  if (typeof requestId !== 'string') return null;
  return {
    requestId,
    ...(typeof error === 'string' && { error }),
    ...(existed === true && { existed }),
    ...(isOffset(placedAt) && { placedAt: { x: placedAt.x, y: placedAt.y } }),
    ...(typeof id === 'string' && id.length <= 64 && { id }),
    ...(Array.isArray(skipped) && { skipped: skipped.filter((s): s is string => typeof s === 'string') }),
  };
}
