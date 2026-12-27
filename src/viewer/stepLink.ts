// The screen being stepped through, in the board's address: `#step=<id>`, so a link opens the board at it. What an
// address says is anybody's to write: the id is only ever compared with the board's own.

/** No screen's id is longer. */
const MAX_ID = 100;
const STEP = 'step=';

const partsOf = (hash: string): string[] => hash.replace(/^#/, '').split('&').filter(Boolean);

/** The screen a link names, or null. Never more than 100 characters; not checked against the board. */
export function stepInHash(hash: string): string | null {
  const part = partsOf(hash).find((p) => p.startsWith(STEP));
  if (!part) return null;
  try {
    const id = decodeURIComponent(part.slice(STEP.length));
    return id && id.length <= MAX_ID ? id : null;
  } catch {
    return null;
  }
}

/** The address with the step in it, or with it taken out; anything else in the hash is kept. */
export function withStep(href: string, id: string | null): string {
  const at = href.indexOf('#');
  const base = at < 0 ? href : href.slice(0, at);
  const parts = partsOf(at < 0 ? '' : href.slice(at)).filter((p) => !p.startsWith(STEP));
  if (id !== null) parts.push(STEP + encodeURIComponent(id));
  return parts.length ? `${base}#${parts.join('&')}` : base;
}

/** Puts the step in the address in place, so Back leaves the board as it did before. */
export function putInAddress(history: Pick<History, 'state' | 'replaceState'>, href: string, id: string | null): void {
  try {
    history.replaceState(history.state, '', withStep(href, id));
  } catch {
    // Safari refuses more than about 100 in 30 seconds: the address stays behind, and the board goes on.
  }
}
