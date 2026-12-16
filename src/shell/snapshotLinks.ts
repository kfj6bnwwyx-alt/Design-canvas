// A link clicked in a screen's last-seen snapshot while the app is down (SPEC.md, "Last-seen snapshots"): the screen
// goes to that page's snapshot at its own width, if there is one. What a snapshot says is untrusted, so the click must
// be the person's (the board saw the click itself, in Interact, on that screen, and asked the inspector for the link
// under it: an answer nobody asked for is not taken), and the address is judged here: of
// the app, by `pagePath`, never another site. Plain functions; the screen is moved in inspectorMessages.ts.

import { samePage } from '../shared/paths.ts';
import { pagePath } from './frameOrigins.ts';

/** What a link clicked in a snapshot comes to. */
export type LinkMove =
  /** Nothing: another site, the same page, or not a click to take. */
  | { kind: 'stay' }
  /** To this page's snapshot. */
  | { kind: 'go'; path: string }
  /** To a page of the app there is no snapshot of: the screen stays, and says so. */
  | { kind: 'missing'; path: string };

export interface LinkFacts {
  /** The app's origin, as the board knows it. */
  appOrigin: string | null;
  /** The page the screen shows now. */
  current: string;
  /** The app is down: only then does a snapshot stand in for the page. */
  appDown: boolean;
  /** The Interact tool is on. */
  interacting: boolean;
  /** The board asked this snapshot for the link under a click of the person's (`link-at`), and this is its answer. */
  asked: boolean;
  /** Whether there is a snapshot of this page at the screen's width. */
  has: (path: string) => boolean;
}

export function linkMove(url: string, f: LinkFacts): LinkMove {
  if (!f.interacting || !f.asked || !f.appDown || !f.appOrigin) return { kind: 'stay' };
  const path = pagePath(url, f.appOrigin);
  if (!path || samePage(path, f.current)) return { kind: 'stay' };
  return f.has(path) ? { kind: 'go', path } : { kind: 'missing', path };
}

/** What to say on the screen when there is no snapshot of the page. */
export const noSnapshotNote = (path: string): string => `No snapshot of ${path} yet. The app is down.`;
