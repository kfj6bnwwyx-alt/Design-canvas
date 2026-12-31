// An `srcset` read into its candidates and written back, as a browser reads one: an address runs to the next space,
// with its own commas in it (a data address, a query), and the descriptor runs to the next comma.

export interface SrcCandidate {
  url: string;
  /** `800w`, `2x`, or nothing. */
  descriptor: string;
}

/** Past this many, the rest of a set are left out. */
export const MAX_CANDIDATES = 20;

const CANDIDATE = /[\s,]*([^\s]+)([^,]*)/y;

export function parseSrcset(text: string): SrcCandidate[] {
  const found: SrcCandidate[] = [];
  CANDIDATE.lastIndex = 0;
  let match = CANDIDATE.exec(text);
  while (match && found.length < MAX_CANDIDATES) {
    const [, address, rest] = match;
    // Commas at an address's end close the candidate, with no descriptor after it.
    const url = address.replace(/,+$/, '');
    const closed = url !== address;
    if (closed) CANDIDATE.lastIndex -= rest.length;
    if (url) found.push({ url, descriptor: closed ? '' : rest.trim() });
    match = CANDIDATE.exec(text);
  }
  return found;
}

export const writeSrcset = (set: SrcCandidate[]): string =>
  set.map((c) => (c.descriptor ? `${c.url} ${c.descriptor}` : c.url)).join(', ');

/** How large a candidate is said to be, for choosing the best of one set (all widths, or all densities). */
export function rankOf(descriptor: string): number {
  const size = Number.parseFloat(descriptor);
  return Number.isFinite(size) && size > 0 ? size : 1;
}
