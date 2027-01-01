// Which tokens a changed radius really loses, where each corner came from its own (`var(--a) 0 var(--b) 0`). The edit
// keeps the corners' tokens as the page had them, since a snapshot taken under a preview names the preview's.

import { CORNERS, type Corner, cornersOf } from '../shared/corners.ts';
import type { Change } from '../shared/edit.ts';
import { isObject } from '../shared/guards.ts';
import { isTokenName } from '../shared/tokens.ts';

export type CornerTokens = Partial<Record<Corner, string>>;

/** The corners' tokens from untrusted JSON, keeping only the well-formed ones. */
export function parseCornerTokens(data: unknown): CornerTokens | undefined {
  if (!isObject(data)) return undefined;
  const found = CORNERS.flatMap((c) => (isTokenName(data[c]) ? [[c, data[c]] as const] : []));
  return found.length ? Object.fromEntries(found) : undefined;
}

/** The tokens of a radius's corners that a value written as plain no longer uses anywhere; each once. */
function cornersLost(from: CornerTokens, to: string): string[] {
  const parts = cornersOf(to);
  if (!parts) return [];
  const lost = CORNERS.flatMap((corner, i) => {
    const token = from[corner];
    // A corner given another token has it swapped, as a whole value's token is: nothing is replaced.
    return token && !parts[i]?.startsWith('var(') && !to.includes(`var(${token})`) ? [token] : [];
  });
  return [...new Set(lost)];
}

/** The token or tokens a change's value takes the place of (`--a, --b`); none where it uses a token or loses none. */
export function lostTokens(
  change: Pick<Change, 'token' | 'fromToken'>,
  values?: { to: string; fromCorners?: CornerTokens },
): string | undefined {
  if (change.token) return undefined;
  if (change.fromToken) return change.fromToken;
  return (values?.fromCorners && cornersLost(values.fromCorners, values.to).join(', ')) || undefined;
}
