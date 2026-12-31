// Choosing an edit in the list selects its element in the screen's page. A screen at rest has no page: it is woken
// first, and the element is found by the anchor the edit recorded, since the ids of the page before were its own.

import type { TrackedEdit } from '../model/edits.ts';
import type { ClickedElement, ShellMessage } from '../shared/protocol.ts';

interface Doors {
  send: (frameId: string, msg: ShellMessage) => void;
  /** Whether the screen stands as its snapshot (resting or waking). */
  showsSnapshot: (frameId: string) => boolean;
  /** Wakes the screen and resolves once its page is live. */
  whenLive: (frameId: string) => Promise<void>;
}

/** What finds an element again on a page that loaded since. */
type Anchor = Pick<ClickedElement, 'selector' | 'text' | 'html'>;

/** Select the element the page knows as `id`; in a screen at rest, the one `el` finds once its page is live. */
export function selectIn(frameId: string, id: string, el: Anchor | null | undefined, d: Doors): void {
  if (!el || !d.showsSnapshot(frameId)) {
    d.send(frameId, { type: 'select', id });
    return;
  }
  void d
    .whenLive(frameId)
    .then(() => d.send(frameId, { type: 'select-anchored', selector: el.selector, text: el.text, html: el.html }));
}

export const selectEdit = (t: Pick<TrackedEdit, 'frameId' | 'elementId' | 'edit'>, d: Doors): void =>
  selectIn(t.frameId, t.elementId, t.edit.element, d);
