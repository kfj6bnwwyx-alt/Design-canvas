// Which tokens are raw values and which say what they are for, told only from what each points at. One pass over the
// rows, never a walk along a chain, so a loop in the page's own tokens can't hang it.

/** The names that point straight at each token. */
export function usersOf(rows: readonly { name: string; pointsAt?: string }[]): Map<string, string[]> {
  const users = new Map<string, string[]>();
  for (const { name, pointsAt } of rows) {
    if (!pointsAt) continue;
    const at = users.get(pointsAt);
    if (at) at.push(name);
    else users.set(pointsAt, [name]);
  }
  return users;
}

/** A raw value: something points at it, and it points at nothing and is worked out from nothing (`follows`). */
export const isRaw = (t: { pointsAt?: string; follows?: string; usedBy?: readonly string[] }): boolean =>
  !!t.usedBy?.length && !t.pointsAt && !t.follows;
