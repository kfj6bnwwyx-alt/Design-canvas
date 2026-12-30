// Arrow keys through a family of size tokens (`--space-2`, `--space-3`): by size, from the token a field has.

import { sizeOf } from './sizeTokens.ts';
import type { TokenChoice } from './tokenRows.ts';

/** A token's family: its name up to the last part (`--space-2` is `--space`). A name of one part has none. */
export function familyOf(name: string): string | null {
  const at = name.lastIndexOf('-');
  return at > 2 ? name.slice(0, at) : null;
}

/** The members of a token's family whose sizes can be read, smallest first; empty when the family has fewer than two. */
export function familyMembers(choices: readonly TokenChoice[], name: string): TokenChoice[] {
  const family = familyOf(name);
  if (family === null) return [];
  const members = choices
    // One the element's page doesn't declare would leave it without a value, so the arrows pass it by.
    .filter((c) => familyOf(c.name) === family && sizeOf(c.value) !== null && (!c.elsewhere || c.name === name))
    .sort((a, b) => (sizeOf(a.value) ?? 0) - (sizeOf(b.value) ?? 0));
  return members.length >= 2 && members.some((m) => m.name === name) ? members : [];
}

/**
 * Where an arrow goes from a token: `steps` is false when the token has no family to go through (the value steps as
 * a plain one), `to` is the next larger (`dir` 1) or smaller (-1) token, or null at the family's end.
 */
export function stepToken(
  choices: readonly TokenChoice[],
  name: string,
  dir: 1 | -1,
): { steps: false } | { steps: true; to: TokenChoice | null } {
  const members = familyMembers(choices, name);
  if (!members.length) return { steps: false };
  const at = members.findIndex((m) => m.name === name);
  return { steps: true, to: members[at + dir] ?? null };
}
