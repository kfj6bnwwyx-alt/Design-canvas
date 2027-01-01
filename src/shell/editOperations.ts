// What the edits list can do, each step in order: tell the screens what to preview or drop, and change the list.

import { deviceOf, type FrameModel } from '../model/board.ts';
import { type EditPages, NO_ROUTES } from '../model/editPages.ts';
import {
  changeKey,
  type EditContext,
  editFor,
  isTokenTracked,
  isUnderAnother,
  onPage,
  originalIn,
  originalToken,
  originalValue,
  recordChange,
  type Scope,
  type TrackedEdit,
} from '../model/edits.ts';
import { chooseVersion, forkEdits, unchoose } from '../model/editVersions.ts';
import { placeFields, spreads } from '../model/placeReach.ts';
import { reanchored } from '../model/reanchor.ts';
import { recordToken, type TokenChange, tokenEdit, withoutToken } from '../model/tokenEdits.ts';
import type { ElementSnapshot, StyleProp } from '../shared/protocol.ts';
import type { Inspectors } from './bridge.ts';
import { setStyleMessage, valuesFor } from './editMessages.ts';
import type { editPreviews } from './editPreviews.ts';
import type { CssScale } from './scaleCore.ts';
import type { ElementSelection } from './selection.ts';

export type IsInSource = (t: TrackedEdit) => boolean;

export interface EditWork {
  /** The list as it stands, ahead of React's render. */
  latest: { readonly current: TrackedEdit[] };
  /** Changes build on each other within a tick: picking a version right after discarding another. */
  changeEdits: (edit: (list: TrackedEdit[]) => TrackedEdit[]) => void;
  inspectors: Inspectors;
  frames: FrameModel[];
  previews: ReturnType<typeof editPreviews>;
  scale: CssScale;
  context: EditContext;
}

/** What the page itself has for a prop, with no other instance's preview over it. */
const pageValue = (el: ElementSnapshot, prop: StyleProp): string => el.under?.[prop] ?? el.styles[prop];

/** How far the next change goes: as the edit does, or as chosen now for one that starts over or isn't there yet. */
function nextReach(existing: TrackedEdit | undefined, el: ElementSnapshot, { verified, reachOf }: EditContext) {
  const had = existing?.edit.componentReach;
  if (existing && had && !verified?.(existing)) return had;
  return reachOf?.(el, had?.reach) ?? had;
}

/** Preview a value in every screen on the element's page, and in the one it was changed in whatever that shows. */
function previewChange(
  work: EditWork,
  { frameId, el }: ElementSelection,
  prop: StyleProp,
  value: string,
  scope: Scope | null,
) {
  const { latest, inspectors, previews } = work;
  const group = previews.groupOf(frameId);
  const existing = editFor(latest.current, el, group, work.context);
  const original = originalIn(existing, prop, scope, work.context.verified) ?? pageValue(el, prop);
  // Going back to the original value removes the override instead of pinning it, unless another's would show then.
  const under = isUnderAnother(latest.current, existing, el, changeKey(prop, scope?.media), value, group);
  const back = value === original && !under;
  // One id per edit everywhere, so resets reach every screen's copy.
  const msg = setStyleMessage(el, existing?.elementId ?? el.id, prop, back ? null : value, scope);
  // How far the edit will go once recorded, to preview it that far.
  const next = {
    edit: {
      element: existing?.edit.element ?? el,
      componentReach: nextReach(existing, el, work.context),
    },
    group,
  } as TrackedEdit;
  const showing = previews.shownOn(next, el.page);
  for (const f of showing) {
    const onPage = previews.showing(group, el.page).includes(f);
    inspectors.send(f.id, { ...msg, ...previews.siblingOf(f.path, el.page), ...placeFields(next, onPage) });
  }
  if (!showing.some((f) => f.id === frameId)) inspectors.send(frameId, { ...msg, ...placeFields(next, true) });
}

/** `thread`: the comment thread the change answers, for one Claude suggested there. */
export function applyChange(
  work: EditWork,
  sel: ElementSelection,
  prop: StyleProp,
  value: string,
  scope: Scope | null,
  thread?: string,
) {
  const { frameId, el } = sel;
  previewChange(work, sel, prop, value, scope);
  const frame = work.frames.find((f) => f.id === frameId);
  const width = frame && deviceOf(frame).width;
  // Under another's preview the snapshot names that one's token, if any: the page's own isn't known.
  const was = el.under?.[prop] !== undefined ? {} : undefined;
  const { css, payload } = valuesFor(work.scale, el, prop, pageValue(el, prop), value, scope, was, width);
  const group = work.previews.groupOf(frameId);
  work.changeEdits((list) => recordChange(list, el, prop, css, payload, work.context, scope, frameId, group, thread));
}

/**
 * A token's value changed: previewed in every screen of the board, variants too, and recorded as the token's own edit.
 * `value` back at what the page has drops the edit and the preview.
 */
export function applyToken({ latest, frames, inspectors, changeEdits, context }: EditWork, change: TokenChange) {
  changeEdits((list) => recordToken(list, change, context));
  const shown = tokenEdit(latest.current, change.name, change.selector) ? change.to : null;
  const selector = change.selector ? { selector: change.selector } : {};
  for (const f of frames) inspectors.send(f.id, { type: 'set-token', name: change.name, value: shown, ...selector });
}

/** A new token's edit takes what was given it along, unless it is in the source by now: its name, if this is one. */
function newToken({ context }: EditWork, t: TrackedEdit | undefined): string | undefined {
  return t?.edit.token?.added && !context.verified?.(t) ? t.edit.token.name : undefined;
}

/** The ids of the edits that go when an element's is discarded, which is more than one for a new token. */
export function leavingWith(work: EditWork, elementId: string): string[] {
  const list = work.latest.current;
  const token = newToken(
    work,
    list.find((t) => t.elementId === elementId),
  );
  const left = token ? withoutToken(list, token) : list.filter((t) => t.elementId !== elementId);
  const stays = new Set(left.map((t) => t.edit.id));
  return list.map((t) => t.edit.id).filter((id) => !stays.has(id));
}

/** Discard an edit, its previews with it, and what `leavingWith` says goes too. */
export function resetElement(work: EditWork, elementId: string): void {
  const { latest, previews, changeEdits } = work;
  const t = latest.current.find((e) => e.elementId === elementId);
  const token = newToken(work, t);
  if (token) restoreList(work, withoutToken(latest.current, token));
  else {
    if (t) previews.resetIn(t);
    changeEdits((list) => list.filter((e) => e.elementId !== elementId));
  }
}

/**
 * Pick one version of a page: its edits become the ones to send; the other versions' edits are marked not chosen and
 * their previews go. Returns the list as it now stands.
 */
export function choosePage(
  { latest, previews, changeEdits, context }: EditWork,
  group: string,
  page: string,
  inSource?: IsInSource,
): TrackedEdit[] {
  changeEdits((list) => chooseVersion(list, group, page, inSource, context.pages));
  for (const t of latest.current) if (t.notChosen) previews.resetIn(t);
  return latest.current;
}

/**
 * Record a change Claude proposed for a variant (propose_variant): `snap` is the element as its source screen shows
 * it. Previews in the variant now if its page is up, else when it loads (replay).
 */
export function proposeChange(
  { changeEdits, inspectors, scale, context }: EditWork,
  variant: FrameModel,
  sourceGroup: string,
  snap: ElementSnapshot,
  prop: StyleProp,
  value: string,
  scope: Scope | null,
) {
  const el = { ...snap, id: `${snap.id}~${variant.id}` };
  changeEdits((list) => {
    // The source may show a preview: its edit knows the value the page really had.
    const real =
      originalValue(list, snap, prop, scope, sourceGroup, context.verified, context.pages) ?? snap.styles[prop];
    const was = originalToken(list, snap, prop, scope, sourceGroup, context.verified, context.pages);
    const { css, payload } = valuesFor(scale, snap, prop, real, value, scope, was, deviceOf(variant).width);
    return recordChange(list, el, prop, css, payload, context, scope, variant.id, variant.id);
  });
  inspectors.send(variant.id, setStyleMessage(snap, el.id, prop, value, scope));
}

/** Start a new variant with copies of the edits its source shows; they preview once its page loads. */
export function forkInto(
  { changeEdits, previews, context }: EditWork,
  source: FrameModel,
  variant: FrameModel,
  inSource?: IsInSource,
) {
  const group = previews.groupOf(source.id);
  changeEdits((list) => [
    ...list,
    ...forkEdits(list, group, source.path, variant.id, context.idFor, inSource, context.pages),
  ]);
}

/** The chosen version of a page went away: the others come back, with their previews. */
export function reopenPage({ latest, previews, changeEdits, context }: EditWork, page: string) {
  const back = latest.current.filter((t) => t.notChosen && onPage(t, page, context.pages));
  changeEdits((list) => unchoose(list, page, context.pages));
  for (const t of back) previews.restorePreview(t);
}

const shownAs = (t: TrackedEdit) =>
  JSON.stringify([
    t.elementId,
    t.group,
    t.values,
    t.notChosen,
    t.edit.componentReach?.reach,
    t.edit.componentReach && t.edit.element?.source,
  ]);

/** An edit `skip` leaves out, unless nothing but its preview shows what it put in the source. */
const leftOut = (t: TrackedEdit, skip: IsInSource, context: EditContext) => skip(t) && !context.unshown?.(t);

/**
 * Make another list the current one (undo, or another browser's changes): what differs loses its previews, and the
 * list's own come back, less those `skip` leaves out.
 */
export function restoreList(
  { latest, previews, changeEdits, context }: EditWork,
  to: TrackedEdit[],
  skip: IsInSource = () => false,
) {
  const before = new Set(latest.current.map(shownAs));
  const after = new Set(to.map(shownAs));
  for (const t of latest.current) if (!after.has(shownAs(t))) previews.resetIn(t);
  changeEdits(() => to);
  for (const t of to)
    if (!before.has(shownAs(t)) && !t.notChosen && !leftOut(t, skip, context)) previews.restorePreview(t);
}

/** Move an edit onto the element picked for it: its old previews go, and it previews on the new one. */
export function reanchorEdit(
  { latest, previews, changeEdits }: EditWork,
  id: string,
  el: ElementSnapshot,
  frameId: string,
) {
  const t = latest.current.find((e) => e.edit.id === id);
  if (!t) return;
  const next = reanchored(t, el, frameId);
  if (next === t) return;
  previews.resetIn(t);
  changeEdits((list) => list.map((e) => (e === t ? next : e)));
  previews.restorePreview(next);
}

export function resetEverything({ frames, inspectors, latest, previews, changeEdits }: EditWork) {
  for (const f of frames) inspectors.send(f.id, { type: 'reset' });
  // A reset of every element's previews doesn't reach a token's sheet.
  for (const t of latest.current) if (isTokenTracked(t)) previews.resetIn(t);
  changeEdits(() => []);
}

/**
 * Re-apply the edits for `page` in a screen that just loaded it; elements are found by selector. `skip` leaves out edits
 * the source already carries (or is being checked for), so a preview never masks the real result.
 */
export function replayIn(
  { latest, previews, context }: EditWork,
  frameId: string,
  page: string,
  skip: IsInSource = () => false,
  /** The page went there by itself, with no load (`moved` in protocol.ts). */
  moved?: true,
) {
  const group = previews.groupOf(frameId);
  for (const t of latest.current) {
    // A token's edit shows in every screen, whatever its page or version.
    const shows = isTokenTracked(t) || (t.group === group && (spreads(t) || onPage(t, page, context.pages)));
    if (shows && !leftOut(t, skip, context)) previews.previewIn(frameId, t, { page, ...(moved && { moved }) });
  }
}

/**
 * A page went to another address by itself, with no load to replay its edits. Only an address of a param route has them
 * put on: on any other the page's own elements are all a preview was ever for.
 */
export function followPage(work: EditWork, frameId: string, page: string, skip?: IsInSource) {
  if ((work.context.pages ?? NO_ROUTES).routeOf(page) !== null) replayIn(work, frameId, page, skip, true);
}

/** Other routes were read: edits show on the addresses that are now one page, and leave those that no longer are. */
export function regroup(work: EditWork, was: EditPages, skip: IsInSource = () => false) {
  const { latest, previews, frames, context } = work;
  const now = context.pages ?? NO_ROUTES;
  for (const t of latest.current) {
    const page = t.edit.element?.page;
    if (page === undefined || t.notChosen || skip(t)) continue;
    const mine = frames.filter(
      (f) => previews.groupOf(f.id) === t.group && was.same(f.path, page) !== now.same(f.path, page),
    );
    for (const f of mine) {
      if (now.same(f.path, page)) previews.previewIn(f.id, t);
      else previews.dropIn(f.id, t);
    }
  }
}

/** The CSS values behind the selected element's changes (`TrackedEdit.values`). */
export const valuesOfSelected = ({ latest, previews, context }: EditWork, { frameId, el }: ElementSelection) =>
  editFor(latest.current, el, previews.groupOf(frameId), context)?.values;

/** The changes on the selected element that apply in this scope. */
export const changesInScope = (
  { latest, previews, context }: EditWork,
  { frameId, el }: ElementSelection,
  scope: Scope | null,
) =>
  editFor(latest.current, el, previews.groupOf(frameId), context)?.edit.changes.filter(
    (c) => (c.media ?? null) === (scope?.media ?? null),
  ) ?? [];
