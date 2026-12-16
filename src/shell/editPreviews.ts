import { samePage } from '../shared/paths.ts';
import type { StyleProp } from '../shared/protocol.ts';
import type { FrameModel } from './board.ts';
import type { Inspectors } from './bridge.ts';
import { changeKey, isTokenTracked, type TrackedEdit } from './edits.ts';
import { tokenNameOf, tokenScopeOf, tokenValueOf } from './tokenEdits.ts';

/** Which screens show which edits, and telling those screens to preview or drop them. */
export function editPreviews(frames: FrameModel[], inspectors: Inspectors) {
  /** A variant's edits are its own; every other screen shares the '' group. */
  const groupOf = (frameId: string) => (frames.find((f) => f.id === frameId)?.variant ? frameId : '');

  /** The screens an edit previews in: its group's, on its page. */
  const showing = (group: string, page: string) =>
    frames.filter((f) => groupOf(f.id) === group && samePage(f.path, page));

  // Only the edit's own group: another group's screens may preview the same element (same selector) themselves.
  const resetIn = (t: TrackedEdit) => {
    const name = tokenNameOf(t);
    const theme = tokenScopeOf(t);
    // A token is the same in every screen, variants too.
    if (name !== null) {
      for (const f of frames)
        inspectors.send(f.id, { type: 'set-token', name, value: null, ...(theme && { selector: theme }) });
    }
    if (!t.edit.element) return;
    const { selector, text, html } = t.edit.element;
    for (const f of frames) {
      if (groupOf(f.id) !== t.group) continue;
      inspectors.send(f.id, { type: 'reset', id: t.elementId, selector, text, html });
    }
  };

  const previewToken = (frameId: string, t: TrackedEdit) => {
    const name = tokenNameOf(t);
    const value = tokenValueOf(t);
    const selector = tokenScopeOf(t);
    if (name !== null && value !== undefined) {
      inspectors.send(frameId, { type: 'set-token', name, value, ...(selector && { selector }) });
    }
  };

  const previewIn = (frameId: string, t: TrackedEdit) => {
    if (!t.edit.element) return previewToken(frameId, t);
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
    if (isTokenTracked(t)) for (const f of frames) previewIn(f.id, t);
    else if (t.edit.element) for (const f of showing(t.group, t.edit.element.page)) previewIn(f.id, t);
  };

  return { groupOf, showing, resetIn, previewIn, restorePreview };
}
