import { samePage } from '../shared/paths.ts';
import type { StyleProp } from '../shared/protocol.ts';
import type { FrameModel } from './board.ts';
import type { Inspectors } from './bridge.ts';
import { changeKey, type TrackedEdit } from './edits.ts';

/** Which screens show which edits, and telling those screens to preview or drop them. */
export function editPreviews(frames: FrameModel[], inspectors: Inspectors) {
  /** A variant's edits are its own; every other screen shares the '' group. */
  const groupOf = (frameId: string) => (frames.find((f) => f.id === frameId)?.variant ? frameId : '');

  /** The screens an edit previews in: its group's, on its page. */
  const showing = (group: string, page: string) =>
    frames.filter((f) => groupOf(f.id) === group && samePage(f.path, page));

  // Only the edit's own group: another group's screens may preview the same element (same selector) themselves.
  const resetIn = (t: TrackedEdit) => {
    for (const f of frames) {
      if (groupOf(f.id) !== t.group) continue;
      const { selector, text, html } = t.edit.element;
      inspectors.send(f.id, { type: 'reset', id: t.elementId, selector, text, html });
    }
  };

  const previewIn = (frameId: string, t: TrackedEdit) => {
    for (const c of t.edit.changes) {
      const value = t.values[changeKey(c.prop, c.media)]?.to;
      if (value === undefined) continue;
      inspectors.send(frameId, {
        type: 'set-style',
        id: t.elementId,
        selector: t.edit.element.selector,
        text: t.edit.element.text,
        html: t.edit.element.html,
        prop: c.prop as StyleProp,
        value,
        media: c.media ?? null,
      });
    }
  };

  /** Put an edit's previews back in the screens that show it. */
  const restorePreview = (t: TrackedEdit) => {
    for (const f of showing(t.group, t.edit.element.page)) previewIn(f.id, t);
  };

  return { groupOf, showing, resetIn, previewIn, restorePreview };
}
