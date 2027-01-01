import { useEffect, useRef, useState } from 'react';
import type { Board, FrameModel } from '../model/board.ts';
import type { EditsCarried } from '../model/carriedEdits.ts';
import { type EditPages, NO_ROUTES } from '../model/editPages.ts';
import { setReach, stampReach } from '../model/editReach.ts';
import type { EditContext, Scope, TrackedEdit } from '../model/edits.ts';
import type { TokenChange } from '../model/tokenEdits.ts';
import type { ComponentReach } from '../shared/edit.ts';
import type { ElementSnapshot, StyleProp } from '../shared/protocol.ts';
import type { Inspectors } from './bridge.ts';
import { changedIn, offScaleIn, overriddenIn, replacedIn } from './editMessages.ts';
import {
  applyChange,
  applyToken,
  changesInScope,
  choosePage,
  type EditWork,
  followPage,
  forkInto,
  type IsInSource,
  leavingWith,
  proposeChange,
  reanchorEdit,
  regroup,
  reopenPage,
  replayIn,
  resetElement,
  resetEverything,
  restoreList,
  valuesOfSelected,
} from './editOperations.ts';
import { editPreviews } from './editPreviews.ts';
import { placedInstances } from './placedInstances.ts';
import { reachStore } from './reachStore.ts';
import { restingScreens } from './restingScreens.ts';
import type { CssScale } from './scaleCore.ts';
import type { ElementSelection } from './selection.ts';
import { similarReaches } from './similarReaches.ts';
import { useChanges } from './useChanges.ts';
import { useEditContext } from './useEditContext.ts';
import { useSavedEdits } from './useSavedEdits.ts';

const restsWithNone = (t: TrackedEdit, f: FrameModel): boolean =>
  restingScreens.showsSnapshot(f.id) && placedInstances.hasNone(t, f);

export interface EditsApi {
  edits: TrackedEdit[];
  /** `thread`: the comment thread the change answers, for one Claude suggested there. */
  change: (sel: ElementSelection, prop: StyleProp, value: string, scope: Scope | null, thread?: string) => void;
  /** A design token's value changed: previewed in every screen, and recorded as the token's own edit. */
  setToken: (change: TokenChange) => void;
  /** Discard an element's edits; its previews (and their mirrors) go everywhere. */
  resetElement: (elementId: string) => void;
  /** The ids of the edits that go with it, which is more than one for a new token. */
  leavingWith: (elementId: string) => string[];
  resetAll: () => void;
  /** Say how far an element's change goes: to its component everywhere, or to this one. */
  setReach: (elementId: string, reach: ComponentReach['reach'], subject?: Omit<ComponentReach, 'reach'>) => void;
  /** Put what is now known of an element's component on its edits that nobody has in hand. */
  stampReach: (elementId: string, said: ComponentReach, source?: string | null) => void;
  /** Move an edit whose element can't be found onto the one picked for it. */
  reanchor: (id: string, el: ElementSnapshot, frameId: string) => void;
  /** Go back to a list from before (undo). */
  restore: (to: TrackedEdit[]) => void;
  /** The last list taken with another browser's changes in it, for undo's history to take them too. */
  carried: EditsCarried | null;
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
  /** The same for a page that went to `page` by itself: only on a param route, whose addresses share their edits. */
  followPage: (frameId: string, page: string, skip?: IsInSource) => void;
  /** Drop an element's previews in every screen, keeping its edit (to measure the source's styles). */
  clearPreview: (t: TrackedEdit) => void;
  restorePreview: (t: TrackedEdit) => void;
  changedProps: (sel: ElementSelection, scope: Scope | null) => Set<string>;
  offScaleProps: (sel: ElementSelection, scope: Scope | null) => Set<string>;
  /** Props whose value was a token's and now is none's, with the token each replaces. */
  replacedProps: (sel: ElementSelection, scope: Scope | null) => Map<string, string>;
  /** Props whose value a class under a width variant sets at the screen's width, with that class. */
  overriddenProps: (sel: ElementSelection, scope: Scope | null) => Map<string, string>;
}

/** Where an edit stands with Claude, as the server says; without it, none was sent. */
export interface Standing {
  /** Verified: a change to it then starts from what the source holds. */
  verified: (t: TrackedEdit) => boolean;
  /** Applied or verified: its preview stays off. */
  inSource: IsInSource;
  /** Not sent, changed since or failed: what it says of its element may be brought up to date. */
  isOpen: (t: TrackedEdit) => boolean;
  /** A new token in the source that no page has yet: its preview stays on. */
  unshown?: (t: TrackedEdit) => boolean;
  isSent: (id: string) => boolean;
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
  standing?: Standing,
  /** Which addresses are one page for edits. */
  pages: EditPages = NO_ROUTES,
): EditsApi {
  const [edits, setEdits] = useState<TrackedEdit[]>([]);
  const { latest, change: changeEdits } = useChanges(edits, setEdits);
  const ids = useEditContext(framework, scale.css);

  const frames = board?.frames ?? [];
  const previews = editPreviews(frames, inspectors, pages, restsWithNone);
  const context: EditContext = {
    ...ids,
    pages,
    similarOf: (at) => similarReaches.of(at, pages),
    reachOf: reachStore.reachOf,
    ...(standing && { verified: standing.verified, unshown: standing.unshown }),
  };
  const work: EditWork = { latest, changeEdits, inspectors, frames, previews, scale, context };

  // The routes are read after the first pages have loaded, and again as the code changes.
  const grouped = useRef(pages);
  useEffect(() => {
    const was = grouped.current;
    grouped.current = pages;
    if (was !== pages) regroup(work, was, standing?.inSource);
  });

  const [carried, setCarried] = useState<EditsCarried | null>(null);
  const adopt = (merged: TrackedEdit[]) => {
    const before = latest.current;
    restoreList(work, merged, standing?.inSource);
    setCarried((last) => ({ before, after: merged, pages, n: (last?.n ?? 0) + 1 }));
  };
  useSavedEdits(target, {
    edits,
    setEdits,
    latest,
    adopt,
    pages,
    ...(standing && { isSent: standing.isSent, isVerified: standing.verified }),
  });

  return {
    edits,
    change: (...args) => applyChange(work, ...args),
    setToken: (change) => applyToken(work, change),
    resetElement: (elementId) => resetElement(work, elementId),
    leavingWith: (elementId) => leavingWith(work, elementId),
    resetAll: () => resetEverything(work),
    reanchor: (...args) => reanchorEdit(work, ...args),
    setReach: (...args) => restoreList(work, setReach(latest.current, ...args), standing?.inSource),
    stampReach: (elementId, said, source) =>
      restoreList(
        work,
        stampReach(latest.current, elementId, said, (t) => !standing || standing.isOpen(t), source),
        standing?.inSource,
      ),
    restore: (to) => restoreList(work, to),
    carried,
    removeGroup: (group) => changeEdits((list) => list.filter((t) => t.group !== group)),
    fork: (...args) => forkInto(work, ...args),
    reopen: (page) => reopenPage(work, page),
    choose: (...args) => choosePage(work, ...args),
    propose: (...args) => proposeChange(work, ...args),
    groupOf: previews.groupOf,
    replay: (frameId, page, skip) => replayIn(work, frameId, page, skip),
    followPage: (...args) => followPage(work, ...args),
    clearPreview: previews.resetIn,
    restorePreview: previews.restorePreview,
    changedProps: (sel, scope) => changedIn(changesInScope(work, sel, scope)),
    offScaleProps: (sel, scope) => offScaleIn(changesInScope(work, sel, scope)),
    replacedProps: (sel, scope) => replacedIn(changesInScope(work, sel, scope), valuesOfSelected(work, sel)),
    overriddenProps: (sel, scope) => overriddenIn(changesInScope(work, sel, scope)),
  };
}
