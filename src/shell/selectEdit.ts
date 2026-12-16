// Choosing an edit in the list selects its element in the screen's page. A screen at rest has no page: it is woken
// first, and the element is found by the anchor the edit recorded, since the ids of the page before were its own.

import type { ShellMessage } from '../shared/protocol.ts';
import type { TrackedEdit } from './edits.ts';

interface Doors {
  send: (frameId: string, msg: ShellMessage) => void;
  /** Whether the screen stands as its snapshot (resting or waking). */
  showsSnapshot: (frameId: string) => boolean;
  /** Wakes the screen and resolves once its page is live. */
  whenLive: (frameId: string) => Promise<void>;
}

export function selectEdit(t: Pick<TrackedEdit, 'frameId' | 'elementId' | 'edit'>, d: Doors): void {
  const el = t.edit.element;
  if (!el || !d.showsSnapshot(t.frameId)) {
    d.send(t.frameId, { type: 'select', id: t.elementId });
    return;
  }
  void d
    .whenLive(t.frameId)
    .then(() => d.send(t.frameId, { type: 'select-anchored', selector: el.selector, text: el.text, html: el.html }));
}
