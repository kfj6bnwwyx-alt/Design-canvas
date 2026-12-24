import type { StyleProp } from '../shared/protocol.ts';
import type { FrameModel } from './board.ts';
import type { Inspectors } from './bridge.ts';
import { type EditPages, NO_ROUTES } from './editPages.ts';
import { changeKey, isTokenTracked, type TrackedEdit } from './edits.ts';
import { tokenNameOf, tokenScopeOf, tokenValueOf } from './tokenEdits.ts';

/** Where a preview goes: the address the screen is on, if the board doesn't have it yet, and whether it just went there. */
interface At {
  page?: string;
  moved?: true;
}

/** Which screens show which edits, and telling those screens to preview or drop them. */
export function editPreviews(frames: FrameModel[], inspectors: Inspectors, pages: EditPages = NO_ROUTES) {
  /** A variant's edits are its own; every other screen shares the '' group. */
  const groupOf = (frameId: string) => (frames.find((f) => f.id === frameId)?.variant ? frameId : '');

  /** The screens an edit previews in: its group's, on its page or another address of its route. */
  const showing = (group: string, page: string) =>
    frames.filter((f) => groupOf(f.id) === group && pages.same(f.path, page));

  /** Said of a screen on another address of the route the element was recorded on: it finds it by its kind there. */
  const siblingOf = (path: string | undefined, page: string) =>
    path !== undefined && pages.isSibling(path, page) ? { sibling: true as const } : {};

  const pathOf = (frameId: string) => frames.find((f) => f.id === frameId)?.path;

  const dropIn = (frameId: string, t: TrackedEdit) => {
    if (!t.edit.element) return;
    const { selector, text, html, page } = t.edit.element;
    const sibling = siblingOf(pathOf(frameId), page);
    inspectors.send(frameId, { type: 'reset', id: t.elementId, selector, text, html, ...sibling });
  };

  // Only the edit's own group: another group's screens may preview the same element (same selector) themselves.
  const resetIn = (t: TrackedEdit) => {
    const name = tokenNameOf(t);
    const theme = tokenScopeOf(t);
    // A token is the same in every screen, variants too.
    if (name !== null) {
      for (const f of frames)
        inspectors.send(f.id, { type: 'set-token', name, value: null, ...(theme && { selector: theme }) });
    }
    for (const f of frames) if (groupOf(f.id) === t.group) dropIn(f.id, t);
  };

  const previewToken = (frameId: string, t: TrackedEdit) => {
    const name = tokenNameOf(t);
    const value = tokenValueOf(t);
    const selector = tokenScopeOf(t);
    if (name !== null && value !== undefined) {
      inspectors.send(frameId, { type: 'set-token', name, value, ...(selector && { selector }) });
    }
  };

  const previewIn = (frameId: string, t: TrackedEdit, { page = pathOf(frameId), moved }: At = {}) => {
    if (!t.edit.element) return previewToken(frameId, t);
    const sibling = siblingOf(page, t.edit.element.page);
    for (const c of t.edit.changes) {
      const value = t.values[changeKey(c.prop, c.media)]?.to;
      if (value === undefined) continue;
      inspectors.send(frameId, {
        type: 'set-style',
        id: t.elementId,
        selector: t.edit.element.selector,
        text: t.edit.element.text,
        html: t.edit.element.html,
        ...sibling,
        ...(moved && { moved }),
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

  return { groupOf, showing, siblingOf, dropIn, resetIn, previewIn, restorePreview };
}
