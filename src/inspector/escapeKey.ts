// Escape in a page, in Interact. The board's keys are the page's then, so Esc pressed in a screen clicked into would
// never reach the board to let go of it. It's told to the board when it's the page's for no purpose of its own: not
// typed into a field, not with a dialog, modal, menu button left expanded or popover of the page's open (Esc closes those, and the page may have
// just closed one with it), and not used by the page's handlers (`preventDefault`), checked once they've all had it.

import type { InspectMode, InspectorMessage } from '../shared/protocol.ts';
import { attempt } from './attempt.ts';
import { popupOpen } from './expandedPopup.ts';
import { OpenedSince, type PageWindow, type Shown } from './openedSince.ts';
import { openRootsIn } from './openRoots.ts';
import { watchOwnFrames } from './ownFrames.ts';

// A button that says it opened a menu, listbox or the like (`aria-haspopup`, `aria-expanded`) is a layer open too: Esc
// closes the menu, and by the time the handlers have run it is gone, so it is looked for before them.
/** The most time a page's menu has to close on the key before the screen is let go of anyway, in ms. */
const LATEST_MS = 120;
const LAYERS = 'dialog[open], [aria-modal="true"]';
const MENU_BUTTONS = '[aria-haspopup]:not([aria-haspopup="false"])[aria-expanded="true"]';

/** Whether a button says it has its menu open and the menu is, as far as can be told, showing (`expandedPopup.ts`). */
function menuOpen(root: ParentNode): boolean {
  return Array.from(root.querySelectorAll(MENU_BUTTONS)).some(popupOpen);
}

/** Whether a popover is open in `root`; a browser without popovers has none. */
function popoverOpen(root: ParentNode): boolean {
  try {
    return !!root.querySelector(':popover-open');
  } catch {
    return false;
  }
}

function layerIn(root: ParentNode): boolean {
  return !!root.querySelector(LAYERS) || menuOpen(root) || popoverOpen(root);
}

/** Whether the page has a dialog, a modal, a menu or a popover open, in the document or an open shadow root. */
function layerOpen(doc: Document): boolean {
  return layerIn(doc) || openRootsIn(doc).some(layerIn);
}

/** Whether `target` takes typing. It's checked against its own window's classes: a frame's elements are not ours. */
function typesInto(target: EventTarget | null): boolean {
  const el = target as Element | null;
  const View = el?.ownerDocument?.defaultView;
  if (!View || !(el instanceof View.HTMLElement)) return false;
  return el.isContentEditable || /^(INPUT|TEXTAREA|SELECT)$/.test(el.tagName);
}

/**
 * Listen on the page's window, and on the window of each of the page's own frames that can be reached, those there
 * now and those that come (a key pressed in one never reaches the page's window); returns how to stop. A frame from
 * another origin can't be heard. The page's own use of the key wins in each: a field typed into, a layer open, a
 * handler of that frame's that took it, and a layer open in the page itself.
 */
export function hearEscape(
  send: (msg: InspectorMessage) => void,
  mode: () => InspectMode,
  win: Window = window,
  trusted: (e: Event) => boolean = (e) => e.isTrusted,
  /** Whether a box the page opened is showing over it, taking the pointer (the default hit-tests the page). */
  showingOver?: (el: Element) => boolean,
): () => void {
  const waiting = new Map<Event, Shown[]>();
  /** What a page of ours is told of the key just after the page's handlers and a frame: `use` once, in time. */
  const afterFrame = (w: Window, use: () => void) => {
    let done = false;
    const once = () => {
      if (!done) use();
      done = true;
    };
    attempt(() => w.requestAnimationFrame(() => w.setTimeout(once)), undefined);
    w.setTimeout(once, LATEST_MS);
  };
  const layered = (doc: Document) => layerOpen(doc) || layerOpen(win.document);
  const listenIn = (w: Window): (() => void) => {
    const opened = new OpenedSince(w as PageWindow, showingOver);
    const closed = (was: Shown) => attempt(() => opened.closed(was), false);
    const settle = (e: KeyboardEvent) => {
      const open = waiting.get(e);
      if (!waiting.delete(e) || e.defaultPrevented || layered(w.document)) return;
      if (!open?.length) return send({ type: 'escaped' });
      // Something the page may have opened, with no mark of it: if any closed on this key, the key was the page's.
      afterFrame(w, () => {
        if (!open.some(closed)) send({ type: 'escaped' });
      });
    };
    const capture = (e: KeyboardEvent) => {
      if (e.key !== 'Escape' || e.repeat || !trusted(e) || mode() !== 'interact') return;
      if (typesInto(e.composedPath()[0] ?? e.target) || layered(w.document)) return;
      waiting.set(
        e,
        attempt(() => opened.candidates(), []),
      );
      // After the whole dispatch too: a part of the page may stop it before it bubbles up to `settle`.
      setTimeout(() => settle(e));
    };
    // What the page opens is what Esc may then close: watched from the first press, key or pointer over it in Interact,
    // heard before the page's own handlers, so a menu that opens under the pointer is seen to open.
    const input = (e: Event) => {
      if (trusted(e) && mode() === 'interact') opened.arm();
    };
    w.addEventListener('keydown', capture, true);
    w.addEventListener('keydown', settle);
    w.addEventListener('keydown', input, true);
    w.addEventListener('pointerdown', input, true);
    w.addEventListener('pointerover', input, true);
    return () =>
      attempt(() => {
        opened.stop();
        w.removeEventListener('keydown', capture, true);
        w.removeEventListener('keydown', settle);
        w.removeEventListener('keydown', input, true);
        w.removeEventListener('pointerdown', input, true);
        w.removeEventListener('pointerover', input, true);
      }, undefined);
  };
  const stopOwn = listenIn(win);
  const stopFrames = watchOwnFrames(win.document, listenIn);
  return () => {
    stopFrames();
    stopOwn();
  };
}
