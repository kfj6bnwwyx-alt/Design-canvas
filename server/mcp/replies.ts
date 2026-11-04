import type { Refusable } from '../claudeOnCanvas.ts';

export type Reply = { content: { type: 'text'; text: string }[]; isError?: boolean };

export const text = (data: unknown): Reply => ({ content: [{ type: 'text', text: JSON.stringify(data, null, 2) }] });
export const error = (message: string): Reply => ({ content: [{ type: 'text', text: message }], isError: true });

const NOT_CONFIRMED = "The canvas hasn't said how this went. Check with the person before you rely on it.";

/**
 * What to tell Claude about something it asked the open canvas to do, out of `changes` changes: an error if none of it
 * happened, or else `done`, with anything left out named.
 */
export function outcomeOf(result: Refusable, changes: number, done: Record<string, unknown>) {
  if (typeof result === 'string') return error(result);
  if (result?.error) return error(result.error);
  const skipped = result?.skipped ?? [];
  if (skipped.length && skipped.length >= changes) {
    return error(`Nothing was changed: no element on that page matches ${skipped.join(', ')}.`);
  }
  return text({
    ...done,
    ...(skipped.length && {
      skipped,
      skippedWhy: 'No element on that page matches these, so their changes were left out.',
    }),
    ...(!result && { note: NOT_CONFIRMED }),
  });
}
