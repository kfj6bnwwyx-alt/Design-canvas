import { useMemo, useRef, useState } from 'react';
import type { ElementSnapshot, StyleProp } from '../shared/protocol.ts';
import { type Board, type FrameModel, samePage } from './board.ts';
import type { Inspectors } from './bridge.ts';
import { editPreviews } from './editPreviews.ts';
import {
  chooseVersion,
  type EditContext,
  findEdit,
  forkEdits,
  formatEditId,
  originalValue,
  recordChange,
  type Scope,
  type TrackedEdit,
  unchoose,
} from './edits.ts';
import type { CssScale } from './scale.ts';
import type { ElementSelection } from './selection.ts';
import { useChanges } from './useChanges.ts';
import { useSavedEdits } from './useSavedEdits.ts';

/** How edits are described to Claude, with ids that stay the same for an element. */
function useEditContext(framework: EditContext['framework'], css: EditContext['css']): EditContext {
  // Payload ids are stable per element (React may run state updaters twice), and the map
  // outlives a change of framework (detection resolving after the first edit), so ids never repeat.
  const ids = useRef(new Map<string, string>());
  const next = useRef(1);
  return useMemo(() => {
    const known = ids.current;
    return {
      framework,
      css,
      idFor: (elementId) => {
        const had = known.get(elementId);
        if (had) return had;
        const id = formatEditId(next.current++);
        known.set(elementId, id);
        return id;
      },
    };
  }, [framework, css]);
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
) {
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
    const msg = {
      type: 'set-style',
      id: existing?.elementId ?? el.id,
      selector: el.selector,
      text: el.text,
      html: el.html,
      prop,
      value: value === original ? null : value,
      media: scope?.media ?? null,
    } as const;
    for (const f of showing(group, el.page)) inspectors.send(f.id, msg);
    if (!showing(group, el.page).some((f) => f.id === frameId)) inspectors.send(frameId, msg);
    // The payload's `from` is the class that sets the prop today, or its CSS value when no class does.
    const css = { from: el.styles[prop], to: value };
    const payload = {
      from: scale.current(prop, el.classes, scope) ?? el.styles[prop],
      to: scale.describe(prop, value, scope),
      offScale: !scale.onScale(prop, value),
    };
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
    changeEdits((list) => chooseVersion(list, group, page, samePage, inSource));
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
      const css = { from: real, to: value };
      const payload = {
        from: scale.current(prop, snap.classes, scope) ?? real,
        to: scale.describe(prop, value, scope),
        offScale: !scale.onScale(prop, value),
      };
      return recordChange(list, el, prop, css, payload, context, scope, variant.id, variant.id);
    });
    inspectors.send(variant.id, {
      type: 'set-style',
      id: el.id,
      selector: snap.selector,
      text: snap.text,
      html: snap.html,
      prop,
      value,
      media: scope?.media ?? null,
    });
  };

  /** Drop every edit in a group (a discarded variant). */
  const removeGroup = (group: string) => changeEdits((list) => list.filter((t) => t.group !== group));

  /** Start a new variant with copies of the edits its source shows; they preview once its page loads. */
  const fork = (source: FrameModel, variant: FrameModel, inSource?: (t: TrackedEdit) => boolean) =>
    changeEdits((list) => [
      ...list,
      ...forkEdits(list, groupOf(source.id), source.path, variant.id, context.idFor, samePage, inSource),
    ]);

  /** The chosen version of a page went away: the others come back, with their previews. */
  const reopen = (page: string) => {
    const back = latest.current.filter((t) => t.notChosen && samePage(t.edit.element.page, page));
    changeEdits((list) => unchoose(list, page, samePage));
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

  /** Props changed on an element within one scope, for the panel's markers. */
  const changedProps = (sel: ElementSelection, scope: Scope | null): Set<string> =>
    new Set(inScope(sel, scope).map((c) => c.prop));

  /** Changed props whose new value is off the scale, for the panel's warnings. */
  const offScaleProps = (sel: ElementSelection, scope: Scope | null): Set<string> =>
    new Set(
      inScope(sel, scope)
        .filter((c) => c.offScale)
        .map((c) => c.prop),
    );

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
    changedProps,
    offScaleProps,
  };
}
