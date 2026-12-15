import { withoutHash } from '../shared/paths.ts';

/**
 * What sending a screen to an address does to its document. A browser told to go to an address that differs from the
 * current one only in its #fragment (or is the same with one) doesn't load a document: a hash-routed app just hears
 * `hashchange`, and the same address again does nothing at all. The shell can't read the screen's own location, but
 * the screen's page follows it (`navigated`), so the address it had on the board is the one to compare.
 *
 * - `load`: a new document, which says hello when it's there.
 * - `within`: the same document, now at another hash. Nothing says hello, so the screen mustn't be muted to wait for it.
 * - `reload`: the same address with a hash, which the page has to be asked to reload.
 */
export type Move = 'load' | 'within' | 'reload';

export function moveOf(from: string | undefined, to: string): Move {
  if (from === undefined || !to.includes('#') || withoutHash(from) !== withoutHash(to)) return 'load';
  return from === to ? 'reload' : 'within';
}
