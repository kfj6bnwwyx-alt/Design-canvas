import type { FrameModel } from '../model/board.ts';
import { type EditPages, NO_ROUTES } from '../model/editPages.ts';
import { changeKey, isTokenTracked, type TrackedEdit } from '../model/edits.ts';
import { placeFields, spreads } from '../model/placeReach.ts';
import { tokenNameOf, tokenScopeOf, tokenValueOf } from '../model/tokenEdits.ts';
import type { StyleProp } from '../shared/protocol.ts';
import type { Inspectors } from './bridge.ts';

/** Where a preview goes: the address the screen is on, if the board doesn't have it yet, and whether it just went there. */
interface At {
  page?: string;
  moved?: true;
}

/** Which screens show which edits, and telling those screens to preview or drop them. */
export function editPreviews(
  frames: FrameModel[],
  inspectors: Inspectors,
  pages: EditPages = NO_ROUTES,
  /** Whether a screen is at rest and its page said it has no instance: it isn't woken to be told again. */
  restsWithNone: (t: TrackedEdit, f: FrameModel) => boolean = () => false,
) {
  /** A variant's edits are its own; every other screen shares the '' group. */
  const groupOf = (frameId: string) => (frames.find((f) => f.id === frameId)?.variant ? frameId : '');

  /** The screens an edit previews in: its group's, on its page or another address of its route. */
  const showing = (group: string, page: string) =>
    frames.filter((f) => groupOf(f.id) === group && pages.same(f.path, page));

  /** The screens one edit previews in: a change to a component everywhere shows on every page of its group. */
  const shownOn = (t: TrackedEdit, page: string) =>
    spreads(t) ? frames.filter((f) => groupOf(f.id) === t.group && !passedOver(t, f)) : showing(t.group, page);

  const passedOver = (t: TrackedEdit, f: FrameModel) =>
    spreads(t) && !pages.same(f.path, t.edit.element?.page ?? '') && restsWithNone(t, f);

  /** Said of a screen on another address of the route the element was recorded on: it finds it by its kind there. */
  const siblingOf = (path: string | undefined, page: string) =>
    path !== undefined && pages.isSibling(path, page) ? { sibling: true as const } : {};

  const pathOf = (frameId: string) => frames.find((f) => f.id === frameId)?.path;

  const dropIn = (frameId: string, t: TrackedEdit) => {
    if (!t.edit.element) return;
    const { selector, text, html, page } = t.edit.element;
    const path = pathOf(frameId);
    // A screen on another page only ever had the other instances: looking for the element there would find another.
    if (spreads(t) && path !== undefined && !pages.same(path, page)) {
      return inspectors.send(frameId, { type: 'reset', id: t.elementId });
    }
    const sibling = siblingOf(path, page);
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
    for (const f of frames) if (groupOf(f.id) === t.group && !passedOver(t, f)) dropIn(f.id, t);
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
    const place = placeFields(t, page === undefined || pages.same(page, t.edit.element.page));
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
        ...place,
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
    else if (t.edit.element) for (const f of shownOn(t, t.edit.element.page)) previewIn(f.id, t);
  };

  return { groupOf, showing, shownOn, siblingOf, dropIn, resetIn, previewIn, restorePreview };
}
