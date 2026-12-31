// A row about an element in a screen's right-click menu (*Copy name*, *Ask Claude*) does what the panel does for the
// selection, so the element is selected first: its page is asked to, and the row's action waits for the page's answer.
// Not done from what the menu carried: taking the menu up selects the screen, which lets go of an element selected in
// it, and the page's word of that would come after and let go of this one too.

import type { ClickedElement, InspectorMessage } from '../shared/protocol.ts';

/** How long a page may take to select it: past this what was chosen is dropped, not done out of the blue. */
export const PICK_WITHIN = 4000;

interface Waiting {
  frameId: string;
  element: ClickedElement;
  then: () => void;
  until: number;
}

export class MenuPicks {
  private waiting: Waiting | null = null;

  constructor(private readonly now: () => number = () => Date.now()) {}

  /** Do `then` once this screen's page says the element is selected. A later one takes the place of an earlier. */
  wait(frameId: string, element: ClickedElement, then: () => void): void {
    this.waiting = { frameId, element, then, until: this.now() + PICK_WITHIN };
  }

  /**
   * What to do after this selection is on the board, once; null when nothing waits for it. A person's own pick
   * (`under`, the mode it was made in) means they have moved on, so what waited is dropped.
   */
  taken(frameId: string, msg: Extract<InspectorMessage, { type: 'selected' }>): (() => void) | null {
    const wanted = this.waiting;
    if (!wanted || msg.again) return null;
    // A screen that was at rest has a new page, whose ids are its own: there it's found by its selector.
    const same = msg.element.id === wanted.element.id || msg.element.selector === wanted.element.selector;
    const its = !msg.under && frameId === wanted.frameId && same;
    if (its || msg.under) this.waiting = null;
    return its && this.now() <= wanted.until ? wanted.then : null;
  }

  /** The screen left the board: what waited for its page is dropped. */
  forget(frameId: string): void {
    if (this.waiting?.frameId === frameId) this.waiting = null;
  }
}

export const menuPicks = new MenuPicks();
