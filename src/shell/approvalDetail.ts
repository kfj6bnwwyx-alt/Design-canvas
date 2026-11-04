/** Past this many lines, what's being approved doesn't fit its box, and what's below the fold counts as much as the rest. */
const LONG_LINES = 12;
/** About as much as those lines hold in the panel, since one long line wraps to fill the box just the same. */
const LONG_CHARS = 500;

/** What to say about a request too long to read at a glance, or null when it isn't. */
export function longDetailNote(detail: string): string | null {
  const lines = detail.split('\n').length;
  const size =
    lines > LONG_LINES ? `${lines} lines` : detail.length > LONG_CHARS ? `${detail.length} characters` : null;
  return size && `${size}. Scroll through all of it before you allow it.`;
}
