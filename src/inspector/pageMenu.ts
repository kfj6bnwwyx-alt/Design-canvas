// A board key pressed from a page in Interact (⌘ shortcuts are the only keys the board takes there) moves the board
// while a menu of the page's stays open over its own screen. The page is told Esc, as if pressed, so it closes it. Only
// a button that says its menu or list is open is taken for one (never a dialog, whose Esc can throw away what was
// typed in it), and a page that closes it some other way keeps it open.

import type { InspectMode } from '../shared/protocol.ts';
import { popupOpen } from './expandedPopup.ts';
import { openRootsIn } from './openRoots.ts';

const MENU_BUTTONS = ['true', 'menu', 'listbox']
  .map((kind) => `[aria-haspopup="${kind}"][aria-expanded="true"]`)
  .join(', ');

/** The buttons whose menu is showing, in the document or an open shadow root. */
function openMenuButtons(doc: Document): Element[] {
  const roots: ParentNode[] = [doc, ...openRootsIn(doc)];
  return roots.flatMap((root) => Array.from(root.querySelectorAll(MENU_BUTTONS))).filter(popupOpen);
}

/** Where a key pressed now would go: what has focus, else the menu's button. */
function keyTarget(doc: Document, button: Element): Element {
  const focused = doc.activeElement;
  return focused && focused !== doc.body && focused !== doc.documentElement ? focused : button;
}

/** Tell the page Esc if it has a menu open. Only in Interact, where the board's keys leave those open. */
export function closePageMenus(doc: Document, mode: InspectMode): void {
  if (mode !== 'interact') return;
  const [button] = openMenuButtons(doc);
  if (!button) return;
  const target = keyTarget(doc, button);
  const View = doc.defaultView;
  if (!View) return;
  for (const type of ['keydown', 'keyup']) {
    target.dispatchEvent(
      new View.KeyboardEvent(type, { key: 'Escape', code: 'Escape', bubbles: true, composed: true, cancelable: true }),
    );
  }
}
