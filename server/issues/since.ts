// Where an incremental `canvas issues` pull reads from: `.canvas/issues.json` keeps, per repository, the newest update
// seen in a pull that finished with nothing left out, and the next pull asks only for what changed since.

/** A pull reads from a little before the mark, so an issue updated while the last pull was running isn't missed. */
export const SINCE_MARGIN_MS = 10 * 60_000;

/** A repository's name as the marks key it. */
const keyOf = (repo: string) => repo.toLowerCase();

/** The time to search from (the mark minus the margin, in the form GitHub reads), or undefined to read everything. */
export function readFrom(marks: Record<string, string>, repo: string): string | undefined {
  const mark = Date.parse(marks[keyOf(repo)] ?? '');
  if (Number.isNaN(mark)) return undefined;
  return new Date(mark - SINCE_MARGIN_MS).toISOString().replace(/\.\d{3}Z$/, 'Z');
}

/**
 * The marks after a pull. Only a complete pull moves the repository's mark, to the newest update it saw; it never goes
 * back, and a pull that read nothing leaves it.
 */
export function markAfter(
  marks: Record<string, string>,
  repo: string,
  issues: Array<{ updatedAt?: string }>,
  complete: boolean,
): Record<string, string> {
  if (!complete) return marks;
  const key = keyOf(repo);
  const times = [marks[key], ...issues.map((i) => i.updatedAt)].filter(
    (t): t is string => !!t && !Number.isNaN(Date.parse(t)),
  );
  if (!times.length) return marks;
  const newest = times.reduce((a, b) => (Date.parse(b) > Date.parse(a) ? b : a));
  return newest === marks[key] ? marks : { ...marks, [key]: newest };
}
