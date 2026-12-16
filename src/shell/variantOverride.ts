// What the panel and the edits list say of a change that a class under a width variant shadows (SPEC.md, "Edit payload",
// `overriddenBy`): the page shows that class's value at this width, so the change to the base class doesn't show there,
// and verification looks for it only in the screens where the base class is the one in force.

import type { Change } from '../shared/edit.ts';
import { deviceOf, type FrameModel } from './board.ts';
import { isTokenTracked, type TrackedEdit } from './edits.ts';
import type { CssScale } from './scaleCore.ts';

/** The short label in the edits list. */
export const overriddenLabel = (cls: string): string => `${cls} sets this at this width`;

/** The field's warning: the change is to the base class, which the page doesn't show at this width. */
export const overriddenWarning = (cls: string): string =>
  `${overriddenLabel(cls)}: the change is to the base class, so the page keeps showing ${cls} here. Claude is told.`;

/** What an applied edit's row says when no open screen can show its change. */
export const NO_SCREEN_SHOWS_BASE =
  'A class under a variant sets this at the width of every open screen, so the change to the base class can’t be seen to land. Open a screen where the base class applies.';

/** Whether a screen shows a change's variant class instead of what the change is to. */
export type Shadowed = (change: Change, frame: FrameModel) => boolean;

/** Which screens a variant class applies at, by the device width each is drawn at. */
export const shadowedBy =
  (scale: CssScale): Shadowed =>
  (c, f) =>
    !c.media && !!c.overriddenBy && !!scale.appliesAt?.(c.overriddenBy, deviceOf(f).width);

/** Whether a change is shadowed in every one of the screens that would show it, and there is one. */
export const shadowedEverywhere = (c: Change, showing: readonly FrameModel[], shadowed: Shadowed): boolean =>
  showing.length > 0 && showing.every((f) => shadowed(c, f));

/** Whether none of an element edit's changes can be seen in any of these screens: each one is shadowed in all of them. */
export const unshowable = (t: TrackedEdit, showing: readonly FrameModel[], shadowed: Shadowed): boolean =>
  !isTokenTracked(t) &&
  t.edit.changes.length > 0 &&
  t.edit.changes.every((c) => shadowedEverywhere(c, showing, shadowed));
