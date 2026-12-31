// Checking that an applied edit really landed (SPEC.md section 6): which
// screens can show it, and whether the measured styles match.

import type { FrameModel } from '../model/board.ts';
import { sameColor } from '../model/colors.ts';
import { type EditPages, NO_ROUTES } from '../model/editPages.ts';
import { changeKey, onPage, type TrackedEdit } from '../model/edits.ts';
import { deviceByName } from '../model/viewport.ts';
import type { Change } from '../shared/edit.ts';
import type { ResolvedValue, StyleProp } from '../shared/protocol.ts';
import { siblingFrames } from './routeSay.ts';
import { px } from './scaleCore.ts';
import { sameShadow } from './shadows.ts';
import { type Compare, normalValue, PROPS } from './styleProps.ts';
import { type Shadowed, shadowedEverywhere } from './variantOverride.ts';

/** The props one screen must show, and the values they should have. */
export interface Check {
  frameId: string;
  expected: Partial<Record<StyleProp, string>>;
  /** The screen's address, where it is another one of the edit's param route: it can verify the edit, never fail it. */
  sibling?: string;
  /** The props no screen at the edit's own address can show: one of the other addresses has to. */
  alone?: StyleProp[];
}

/**
 * Which screens to measure an edit in, and what each should show: every
 * screen on the edit's page, with all-widths changes checked everywhere and a
 * breakpoint change only where the screen's device is in that range. Null
 * when some change has no screen to be checked in yet (the page isn't open, or
 * not at that device size). Screens on other addresses of the edit's param
 * route are measured too, and one can stand in where its own can't show a
 * change (siblingChecks.ts).
 */
export function plan(
  t: TrackedEdit,
  frames: FrameModel[],
  connected: Record<string, boolean>,
  shadowed: Shadowed = () => false,
  pages: EditPages = NO_ROUTES,
): Check[] | null {
  const showing = showingFrames(t, frames, connected);
  const others = siblingsShowing(t, frames, connected, pages);
  const checks = new Map<string, Check>();
  let unseen = 0;
  for (const c of t.edit.changes) {
    const value = t.values[changeKey(c.prop, c.media)]?.to;
    if (value === undefined) continue;
    const own = screensFor(c, showing, shadowed);
    const other = screensFor(c, others, shadowed);
    const alone = !Array.isArray(own);
    if (own === null && other === null) return null;
    if (alone && !Array.isArray(other)) unseen++;
    for (const f of screens(own)) expectIn(checks, f, c, value);
    for (const f of screens(other)) expectIn(checks, f, c, value, { sibling: f.path, alone });
  }
  // Nothing checkable but changes no screen can show: not verified, and not failed either.
  return checks.size === 0 && unseen > 0 ? null : [...checks.values()];
}

/**
 * The screens a change is read in: where it applies, less those where a class under a variant sets the property (the
 * base class's change can't show there). `unseen` when it applies in some but every one of them shows the variant's
 * class; null when none shows the page at the change's device yet.
 */
function screensFor(c: Change, showing: readonly FrameModel[], shadowed: Shadowed): FrameModel[] | 'unseen' | null {
  const there = showing.filter((f) => !c.media || deviceByName(f.device).media === c.media);
  const where = there.filter((f) => !shadowed(c, f));
  if (where.length) return where;
  return shadowedEverywhere(c, there, shadowed) ? 'unseen' : null;
}

const screens = (where: FrameModel[] | 'unseen' | null): FrameModel[] => (Array.isArray(where) ? where : []);

/** Add what a change expects to the screen's check. `at` is for a screen on another address of the route. */
function expectIn(
  checks: Map<string, Check>,
  f: FrameModel,
  c: Change,
  value: string,
  at?: { sibling: string; alone: boolean },
) {
  const check: Check = checks.get(f.id) ?? { frameId: f.id, expected: {}, ...(at && { sibling: at.sibling }) };
  // An all-widths change is overridden by a breakpoint change on the same screen.
  if (!c.media && check.expected[c.prop as StyleProp] !== undefined) return;
  check.expected[c.prop as StyleProp] = value;
  if (at) {
    const { alone = [], ...rest } = check;
    const props = [...alone.filter((p) => p !== c.prop), ...(at.alone ? [c.prop as StyleProp] : [])];
    checks.set(f.id, { ...rest, ...(props.length && { alone: props }) });
    return;
  }
  checks.set(f.id, check);
}

/** The screens that show this edit: its variant, or the ordinary screens for a shared edit, that are connected. */
export function showingFrames(t: TrackedEdit, frames: readonly FrameModel[], connected: Record<string, boolean>) {
  const inGroup = (f: FrameModel) => (t.group ? f.id === t.group : !f.variant);
  return frames.filter((f) => connected[f.id] && inGroup(f) && onPage(t, f.path));
}

/** The connected screens that show this edit on another address of its param route. */
export const siblingsShowing = (
  t: TrackedEdit,
  frames: readonly FrameModel[],
  connected: Record<string, boolean>,
  pages: EditPages,
) => siblingFrames(t, frames, pages).filter((f) => connected[f.id]);

/** Half a pixel either way: fractional layout and rounding, not a real difference. */
const PX_SLACK = 0.5;
/** Opacity and weights: `0.33` against a class's `33%`. */
const NUMBER_SLACK = 0.005;

/** Lengths within half a pixel, each part of a shorthand like `8px 4px` on its own. */
function sameLength(a: string, b: string): boolean {
  const left = a.split(/\s+/);
  const right = b.split(/\s+/);
  return (
    left.length === right.length &&
    left.every((part, i) => {
      const x = px(part);
      const y = px(right[i]);
      return x === null || y === null ? part === right[i] : Math.abs(x - y) <= PX_SLACK;
    })
  );
}

const sameNumber = (a: string, b: string) => Math.abs(Number(a) - Number(b)) <= NUMBER_SLACK;

const COMPARE: Record<Compare, (a: string, b: string) => boolean> = {
  length: sameLength,
  number: sameNumber,
  color: (a, b) => sameColor(a, b) ?? false,
  shadow: sameShadow,
  keyword: () => false,
};

/** Whether two values of a property agree, in the way that property's values compare (see PROPS). */
export function sameValue(prop: StyleProp, want: string, got: string): boolean {
  const a = normalValue(prop, want);
  const b = normalValue(prop, got);
  return a === b || COMPARE[PROPS[prop].compare](a, b);
}

/** A failure reason: what was wanted, what that came to here if it says more, and what the page shows. */
function difference(prop: string, want: string, got: string, resolved: ResolvedValue | undefined): string {
  const here = resolved && 'computed' in resolved && resolved.computed !== want ? ` (${resolved.computed} here)` : '';
  const why =
    resolved && 'unresolved' in resolved ? `. Can't tell what ${want} comes to here: ${resolved.unresolved}` : '';
  return `${prop}: wanted ${want}${here}, got ${got || 'nothing'}${why}`;
}

/**
 * The differences between what a screen should show and what it does, e.g.
 * `padding-top: wanted 16px, got 12px`. `wanted` has what each value comes to on
 * the element, which is the real comparison for `50%` or `1rem`; a value that
 * needs no page to read (`#ff0000`, `bold`) still counts if the page couldn't say.
 */
export function differences(
  expected: Partial<Record<StyleProp, string>>,
  got: Partial<Record<string, string>>,
  wanted: Partial<Record<StyleProp, ResolvedValue>> = {},
): string[] {
  return (Object.entries(expected) as [StyleProp, string | undefined][]).flatMap(([prop, want]) => {
    if (want === undefined) return [];
    const value = got[prop] ?? '';
    const resolved = wanted[prop];
    const computed = resolved && 'computed' in resolved ? resolved.computed : null;
    const same = sameValue(prop, want, value) || (computed !== null && sameValue(prop, computed, value));
    return same ? [] : [difference(prop, want, value, resolved)];
  });
}

/**
 * Why an element wasn't found, said so that a person can act on it. The page may well have been reloaded to show the
 * change (HMR does it for a file that isn't only components), which puts back a state nothing in its address holds: a
 * dialog or menu opened by a click is closed, and its elements are gone, though the change is in the source.
 */
export const notFoundOn = (page: string | undefined): string =>
  `element not found on ${page} (if it sits in a dialog or menu opened by a click, the page lost that when it ` +
  'reloaded: open it again and resend)';
