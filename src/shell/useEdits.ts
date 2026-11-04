import { useState } from 'react';
import { samePage } from '../shared/paths.ts';
import type { ElementSnapshot, StyleProp } from '../shared/protocol.ts';
import type { Board, FrameModel } from './board.ts';
import type { Inspectors } from './bridge.ts';
import { changedIn, offScaleIn, setStyleMessage, valuesFor } from './editMessages.ts';
import { editPreviews } from './editPreviews.ts';
import { type EditContext, findEdit, originalValue, recordChange, type Scope, type TrackedEdit } from './edits.ts';
import { chooseVersion, forkEdits, unchoose } from './editVersions.ts';
import type { CssScale } from './scaleCore.ts';
import type { ElementSelection } from './selection.ts';
import { useChanges } from './useChanges.ts';
import { useEditContext } from './useEditContext.ts';
import { useSavedEdits } from './useSavedEdits.ts';

type IsInSource = (t: TrackedEdit) => boolean;

export interface EditsApi {
  edits: TrackedEdit[];
  /** `thread`: the comment thread the change answers, for one Claude suggested there. */
  change: (sel: ElementSelection, prop: StyleProp, value: string, scope: Scope | null, thread?: string) => void;
  /** Discard an element's edits; its previews (and their mirrors) go everywhere. */
  resetElement: (elementId: string) => void;
  resetAll: () => void;
  /** Go back to a list from before (undo). */
  restore: (to: TrackedEdit[]) => void;
  /** Drop every edit in a group (a discarded variant). */
  removeGroup: (group: string) => void;
  /** Start a new variant with copies of the edits its source shows. */
  fork: (source: FrameModel, variant: FrameModel, inSource?: IsInSource) => void;
  /** The chosen version of a page went away: the others come back, with their previews. */
  reopen: (page: string) => void;
  /** Pick one version of a page. Returns the list as it now stands. */
  choose: (group: string, page: string, inSource?: IsInSource) => TrackedEdit[];
  /** Record a change Claude proposed for a variant (propose_variant). */
  propose: (
    variant: FrameModel,
    sourceGroup: string,
    snap: ElementSnapshot,
    prop: StyleProp,
    value: string,
    scope: Scope | null,
  ) => void;
  groupOf: (frameId: string) => string;
  /** Re-apply the edits for `page` in a screen that just loaded it, less those `skip` leaves out. */
  replay: (frameId: string, page: string, skip?: IsInSource) => void;
  /** Drop an element's previews in every screen, keeping its edit (to measure the source's styles). */
  clearPreview: (t: TrackedEdit) => void;
  restorePreview: (t: TrackedEdit) => void;
  changedProps: (sel: ElementSelection, scope: Scope | null) => Set<string>;
  offScaleProps: (sel: ElementSelection, scope: Scope | null) => Set<string>;
}

/**
 * Pending edits and their live previews. A change previews in every screen
 * showing the same page; screens that load a page later get its edits replayed.
 */
export function useEdits(
  board: Board | null,
  inspectors: Inspectors,
  scale: CssScale,
  framework: EditContext['framework'],
  /** The target app: edits are saved per target and come back after a reload. */
  target: string | null = null,
): EditsApi {
  const [edits, setEdits] = useState<TrackedEdit[]>([]);
  // Changes build on each other within a tick: picking a version right after discarding another.
  const { latest, change: changeEdits } = useChanges(edits, setEdits);
  useSavedEdits(target, edits, setEdits);
  const context = useEditContext(framework, scale.css);

  const frames = board?.frames ?? [];
  const { groupOf, showing, resetIn, previewIn, restorePreview } = editPreviews(frames, inspectors);

  /** `thread`: the comment thread the change answers, for one Claude suggested there. */
  const change = (
    { frameId, el }: ElementSelection,
    prop: StyleProp,
    value: string,
    scope: Scope | null,
    thread?: string,
  ) => {
    const group = groupOf(frameId);
    const existing = findEdit(latest.current, el, group);
    const original = originalValue(latest.current, el, prop, scope, group) ?? el.styles[prop];
    // Going back to the original value removes the override instead of pinning it.
    // One id per edit everywhere, so resets reach every screen's copy.
    const msg = setStyleMessage(el, existing?.elementId ?? el.id, prop, value === original ? null : value, scope);
    for (const f of showing(group, el.page)) inspectors.send(f.id, msg);
    if (!showing(group, el.page).some((f) => f.id === frameId)) inspectors.send(frameId, msg);
    const { css, payload } = valuesFor(scale, el, prop, el.styles[prop], value, scope);
    changeEdits((list) => recordChange(list, el, prop, css, payload, context, scope, frameId, group, thread));
  };

  /** Discard an element's edits; its previews (and their mirrors) go everywhere. */
  const resetElement = (elementId: string) => {
    const t = latest.current.find((e) => e.elementId === elementId);
    if (t) resetIn(t);
    changeEdits((list) => list.filter((e) => e.elementId !== elementId));
  };

  /**
   * Pick one version of a page: its edits become the ones to send; the other
   * versions' edits are marked not chosen and their previews go. Returns the
   * list as it now stands.
   */
  const choose = (group: string, page: string, inSource?: (t: TrackedEdit) => boolean): TrackedEdit[] => {
    changeEdits((list) => chooseVersion(list, group, page, inSource));
    for (const t of latest.current) if (t.notChosen) resetIn(t);
    return latest.current;
  };

  /**
   * Record a change Claude proposed for a variant (propose_variant): `snap` is
   * the element as its source screen shows it. Previews in the variant now if
   * its page is up, else when it loads (replay).
   */
  const propose = (
    variant: FrameModel,
    sourceGroup: string,
    snap: ElementSnapshot,
    prop: StyleProp,
    value: string,
    scope: Scope | null,
  ) => {
    const el = { ...snap, id: `${snap.id}~${variant.id}` };
    changeEdits((list) => {
      // The source may show a preview: its edit knows the value the page really had.
      const real = originalValue(list, snap, prop, scope, sourceGroup) ?? snap.styles[prop];
      const { css, payload } = valuesFor(scale, snap, prop, real, value, scope);
      return recordChange(list, el, prop, css, payload, context, scope, variant.id, variant.id);
    });
    inspectors.send(variant.id, setStyleMessage(snap, el.id, prop, value, scope));
  };

  /** Drop every edit in a group (a discarded variant). */
  const removeGroup = (group: string) => changeEdits((list) => list.filter((t) => t.group !== group));

  /** Start a new variant with copies of the edits its source shows; they preview once its page loads. */
  const fork = (source: FrameModel, variant: FrameModel, inSource?: (t: TrackedEdit) => boolean) =>
    changeEdits((list) => [
      ...list,
      ...forkEdits(list, groupOf(source.id), source.path, variant.id, context.idFor, inSource),
    ]);

  /** The chosen version of a page went away: the others come back, with their previews. */
  const reopen = (page: string) => {
    const back = latest.current.filter((t) => t.notChosen && samePage(t.edit.element.page, page));
    changeEdits((list) => unchoose(list, page));
    for (const t of back) restorePreview(t);
  };

  /** Go back to a list from before (undo): what differs loses its previews, and the list's own come back. */
  const restore = (to: TrackedEdit[]) => {
    const key = (t: TrackedEdit) => JSON.stringify([t.elementId, t.group, t.values, t.notChosen]);
    const before = new Set(latest.current.map(key));
    const after = new Set(to.map(key));
    for (const t of latest.current) if (!after.has(key(t))) resetIn(t);
    changeEdits(() => to);
    for (const t of to) if (!before.has(key(t)) && !t.notChosen) restorePreview(t);
  };

  const resetAll = () => {
    for (const f of frames) inspectors.send(f.id, { type: 'reset' });
    changeEdits(() => []);
  };

  /**
   * Re-apply the edits for `page` in a screen that just loaded it; elements are
   * found by selector. `skip` leaves out edits the source already carries (or is
   * being checked for), so a preview never masks the real result.
   */
  const replay = (frameId: string, page: string, skip: (t: TrackedEdit) => boolean = () => false) => {
    const group = groupOf(frameId);
    for (const t of latest.current) {
      if (t.group === group && samePage(t.edit.element.page, page) && !skip(t)) previewIn(frameId, t);
    }
  };

  /** Drop an element's previews in every screen, keeping its edit (to measure the source's styles). */
  const clearPreview = (t: TrackedEdit) => resetIn(t);

  const inScope = ({ frameId, el }: ElementSelection, scope: Scope | null) =>
    findEdit(latest.current, el, groupOf(frameId))?.edit.changes.filter(
      (c) => (c.media ?? null) === (scope?.media ?? null),
    ) ?? [];

  return {
    edits,
    change,
    resetElement,
    resetAll,
    restore,
    removeGroup,
    fork,
    reopen,
    choose,
    propose,
    groupOf,
    replay,
    clearPreview,
    restorePreview,
    changedProps: (sel: ElementSelection, scope: Scope | null) => changedIn(inScope(sel, scope)),
    offScaleProps: (sel: ElementSelection, scope: Scope | null) => offScaleIn(inScope(sel, scope)),
  };
}
