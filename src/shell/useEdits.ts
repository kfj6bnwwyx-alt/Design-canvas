import { useMemo, useRef, useState } from 'react';
import type { StyleProp } from '../shared/protocol.ts';
import { type Board, samePage } from './board.ts';
import type { Inspectors } from './bridge.ts';
import {
  changeKey,
  type EditContext,
  formatEditId,
  originalValue,
  recordChange,
  type Scope,
  type TrackedEdit,
} from './edits.ts';
import type { CssScale } from './scale.ts';
import type { ElementSelection } from './selection.ts';
import { useLatest } from './useLatest.ts';

/**
 * Pending edits and their live previews. A change previews in every screen
 * showing the same page; screens that load a page later get its edits replayed.
 */
export function useEdits(
  board: Board | null,
  inspectors: Inspectors,
  scale: CssScale,
  framework: EditContext['framework'],
  /** The highest edit number the server already holds; new ids start above it. */
  idFloor = 0,
) {
  const [edits, setEdits] = useState<TrackedEdit[]>([]);
  const latest = useLatest(edits);

  // Payload ids are stable per element (React may run state updaters twice), and the map
  // outlives a change of framework (detection resolving after the first edit), so ids never repeat.
  const ids = useRef(new Map<string, string>());
  const next = useRef(1);
  const floor = useLatest(idFloor);
  const context: EditContext = useMemo(() => {
    const known = ids.current;
    return {
      framework,
      css: scale.css,
      idFor: (elementId) => {
        const had = known.get(elementId);
        if (had) return had;
        // Above anything sent in an earlier session, so a reload never reuses an id Claude has seen.
        next.current = Math.max(next.current, floor.current + 1);
        const id = formatEditId(next.current++);
        known.set(elementId, id);
        return id;
      },
    };
  }, [framework, scale.css, floor]);

  const frames = board?.frames ?? [];

  const change = ({ frameId, el }: ElementSelection, prop: StyleProp, value: string, scope: Scope | null) => {
    const original = originalValue(edits, el.id, prop, scope) ?? el.styles[prop];
    // Going back to the original value removes the override instead of pinning it.
    const msg = {
      type: 'set-style',
      id: el.id,
      selector: el.selector,
      prop,
      value: value === original ? null : value,
      media: scope?.media ?? null,
    } as const;
    for (const f of frames) {
      if (f.id === frameId || samePage(f.path, el.page)) inspectors.send(f.id, msg);
    }
    // The payload's `from` is the class that sets the prop today, or its CSS value when no class does.
    const css = { from: el.styles[prop], to: value };
    const payload = {
      from: scale.current(prop, el.classes, scope) ?? el.styles[prop],
      to: scale.describe(prop, value, scope),
      offScale: !scale.onScale(prop, value),
    };
    setEdits((list) => recordChange(list, el, prop, css, payload, context, scope, frameId));
  };

  /** Discard an element's edits; its previews (and their mirrors) go everywhere. */
  const resetElement = (elementId: string) => {
    for (const f of frames) inspectors.send(f.id, { type: 'reset', id: elementId });
    setEdits((list) => list.filter((t) => t.elementId !== elementId));
  };

  const resetAll = () => {
    for (const f of frames) inspectors.send(f.id, { type: 'reset' });
    setEdits([]);
  };

  const previewIn = (frameId: string, t: TrackedEdit) => {
    for (const c of t.edit.changes) {
      const value = t.values[changeKey(c.prop, c.media)]?.to;
      if (value === undefined) continue;
      inspectors.send(frameId, {
        type: 'set-style',
        id: t.elementId,
        selector: t.edit.element.selector,
        prop: c.prop as StyleProp,
        value,
        media: c.media ?? null,
      });
    }
  };

  /**
   * Re-apply the edits for `page` in a screen that just loaded it; elements are
   * found by selector. `skip` leaves out edits the source already carries (or is
   * being checked for), so a preview never masks the real result.
   */
  const replay = (frameId: string, page: string, skip: (t: TrackedEdit) => boolean = () => false) => {
    for (const t of latest.current) {
      if (samePage(t.edit.element.page, page) && !skip(t)) previewIn(frameId, t);
    }
  };

  /** Drop an element's previews in every screen, keeping its edit (to measure the source's styles). */
  const clearPreview = (t: TrackedEdit) => {
    for (const f of frames) inspectors.send(f.id, { type: 'reset', id: t.elementId });
  };

  /** Put an edit's previews back in every screen on its page. */
  const restorePreview = (t: TrackedEdit) => {
    for (const f of frames) if (samePage(f.path, t.edit.element.page)) previewIn(f.id, t);
  };

  const inScope = (elementId: string, scope: Scope | null) =>
    edits
      .find((e) => e.elementId === elementId)
      ?.edit.changes.filter((c) => (c.media ?? null) === (scope?.media ?? null)) ?? [];

  /** Props changed on an element within one scope, for the panel's markers. */
  const changedProps = (elementId: string, scope: Scope | null): Set<string> =>
    new Set(inScope(elementId, scope).map((c) => c.prop));

  /** Changed props whose new value is off the scale, for the panel's warnings. */
  const offScaleProps = (elementId: string, scope: Scope | null): Set<string> =>
    new Set(
      inScope(elementId, scope)
        .filter((c) => c.offScale)
        .map((c) => c.prop),
    );

  return {
    edits,
    change,
    resetElement,
    resetAll,
    replay,
    clearPreview,
    restorePreview,
    changedProps,
    offScaleProps,
  };
}
