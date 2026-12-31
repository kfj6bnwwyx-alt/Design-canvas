// The small bar at a selected element: which fields it has, what its space reads as, and where it goes on the board.

import type { Box, View } from '../model/viewport.ts';
import type { ElementSnapshot, StyleProp } from '../shared/protocol.ts';
import { TAG_ABOVE, TAG_BELOW, TAG_HEIGHT } from '../shared/tagPlace.ts';
import { parseField, showField } from './fieldValue.ts';
import type { MenuSide } from './menuSpot.ts';
import type { Tool } from './Stage.tsx';
import type { ElementSelection, Selection } from './selection.ts';

export type BarField = 'font-size' | 'font-weight' | 'color' | 'background-color' | 'border-radius' | 'space';

const OF_TEXT: BarField[] = ['font-size', 'font-weight', 'color', 'space'];
const OF_BOX: BarField[] = ['background-color', 'border-radius', 'space'];

// A quoted attribute may hold a `>`.
const OPENING_TAG = /^<[^\s/>]+(?:"[^"]*"|'[^']*'|[^>"'])*>/;
const BEFORE_CONTENT = /^(?:\s|<!--[\s\S]*?-->)+/;

/** Whether the element starts with words of its own; null where `html` was cut short before it says. */
function textFirst(html: string): boolean | null {
  const tag = OPENING_TAG.exec(html);
  if (!tag) return null;
  const rest = html.slice(tag[0].length).replace(BEFORE_CONTENT, '');
  // A lone `…` is where the snapshot stopped, and so is a comment that never ends.
  if (rest === '…' || rest.startsWith('<!--')) return null;
  // Nothing at all is a void element, and `<` is a child or the closing tag: text writes its own as `&lt;`.
  return rest !== '' && !rest.startsWith('<');
}

/** An element whose own text comes first gets its type; a box has no use for a font size. */
export function barFields(el: Pick<ElementSnapshot, 'html' | 'text'>): BarField[] {
  return (textFirst(el.html) ?? el.text !== '') ? OF_TEXT : OF_BOX;
}

const SIDES = ['top', 'right', 'bottom', 'left'] as const;

/** A side as the panel's field shows it: pixels bare, anything else with what it is. */
function shownSide(value: string): string {
  const field = parseField(value);
  return field ? showField(field, 'px') : value;
}

/** The padding's four sides, or the margin's where there is no padding; one number where all four agree. */
export function shownSpace(styles: ElementSnapshot['styles']): { of: 'padding' | 'margin'; text: string } {
  const sides = (of: 'padding' | 'margin') => SIDES.map((side) => shownSide(styles[`${of}-${side}`]));
  const padding = sides('padding');
  const of = padding.some((side) => side !== '0') ? 'padding' : 'margin';
  const shown = of === 'padding' ? padding : sides('margin');
  return { of, text: new Set(shown).size === 1 ? shown[0] : shown.join(' ') };
}

/** The space's mark and warning, from the sides it opens: it stands for them all. */
export function spaceMarks(group: { changed: ReadonlySet<string>; warn: (prop: StyleProp) => string | undefined }): {
  changed: boolean;
  warn: string | undefined;
} {
  const props = (['padding', 'margin'] as const).flatMap((of) => SIDES.map((side) => `${of}-${side}` as StyleProp));
  const warnings = new Set(props.map(group.warn).filter(Boolean));
  return { changed: props.some((p) => group.changed.has(p)), warn: [...warnings].join('\n') || undefined };
}

/** The element the bar is at: one picked in a live page, in Inspect, with the interface showing. */
export function barTarget(
  selection: Selection | null,
  at: { on: boolean; tool: Tool; hidden: boolean },
): ElementSelection | null {
  if (!at.on || at.hidden || at.tool !== 'inspect') return null;
  return selection?.kind === 'element' && !selection.snapshot ? selection : null;
}

/**
 * The part of an element's box inside its screen's: one scrolled out of its screen shows nowhere, whatever of the board
 * its box is over. Null where none of it is in. Both in world px.
 */
export function shownPart(box: Box, screen: Box): Box | null {
  const x = Math.max(box.x, screen.x);
  const y = Math.max(box.y, screen.y);
  const width = Math.min(box.x + box.width, screen.x + screen.width) - x;
  const height = Math.min(box.y + box.height, screen.y + screen.height) - y;
  // Nothing across is out; a box with no height of its own, inside the screen, is still somewhere to stand by.
  const out = (size: number, own: number) => size < 0 || (size === 0 && own > 0);
  return out(width, box.width) || out(height, box.height) ? null : { x, y, width, height };
}

export interface BarSize {
  width: number;
  height: number;
}

/** Between the bar and the element's edge. */
const GAP = 10;
/**
 * The most the gap grows to clear the element's name tag, which is the page's and so grows with the zoom. Past it (from
 * 300% above, sooner below) the bar stays near its element and covers some of the tag.
 */
const MAX_GAP = 60;

/** A gap that clears a tag reaching `reach` page px from its element. */
const clearOfTag = (reach: number, z: number): number => Math.min(MAX_GAP, Math.max(GAP, reach * z));

interface Gaps {
  above: number;
  below: number;
}

/** The tag is over the element, or under one at the top of its page: that side's gap is the wider one. */
const gapsFor = (z: number, tagBelow: boolean): Gaps => ({
  above: tagBelow ? GAP : clearOfTag(TAG_ABOVE, z),
  below: tagBelow ? clearOfTag(TAG_BELOW + TAG_HEIGHT, z) : GAP,
});
/** The board's buttons along the top. */
const TOP_ROOM = 56;
/** The toolbar along the bottom. */
const BOTTOM_ROOM = 72;
const SIDE_ROOM = 12;

/** Centred on `middle`, kept in from the sides; a stage too narrow for that centres it, or shows it from its start. */
function across(middle: number, bar: number, stage: number): number {
  const last = stage - SIDE_ROOM - bar;
  if (last < SIDE_ROOM) return Math.max(0, (stage - bar) / 2);
  return Math.min(last, Math.max(SIDE_ROOM, middle - bar / 2));
}

/** The name over an element's screen, as drawn: the screen's box in world px, and the name's own size in screen px. */
export interface NameBar {
  screen: Box;
  size: BarSize;
}

/** The name's top, where a bar with its corner at `at` would lie over the name; null where it wouldn't. */
function nameUnder(name: NameBar, view: View, at: { left: number; top: number }, bar: BarSize): number | null {
  const left = view.x + name.screen.x * view.z;
  const bottom = view.y + name.screen.y * view.z;
  const top = bottom - name.size.height;
  const across = at.left < left + name.size.width && at.left + bar.width > left;
  return across && at.top < bottom && at.top + bar.height > top ? top : null;
}

/**
 * A bar above its element and over the screen's name goes above the name instead, or below the element; where neither
 * has room it stays. Each gives way once as the board pans, so a small pan never sends it back and forth.
 */
function clearOfName(
  at: { left: number; top: number },
  element: { top: number; bottom: number },
  stage: BarSize,
  bar: BarSize,
  name: NameBar,
  view: View,
  gaps: Gaps,
): number {
  const under = at.top + bar.height <= element.top ? nameUnder(name, view, at, bar) : null;
  if (under === null) return at.top;
  const lifted = under - GAP - bar.height;
  if (lifted >= TOP_ROOM) return lifted;
  const below = element.bottom + gaps.below;
  return below <= stage.height - BOTTOM_ROOM - bar.height ? below : at.top;
}

/**
 * Above the element, else below it, else inside the top of what's in view; under the buttons' room wherever the stage
 * has it, and never over the toolbar.
 */
function down(top: number, bottom: number, bar: number, stage: number, gaps: Gaps): number {
  const last = stage - BOTTOM_ROOM - bar;
  const above = top - gaps.above - bar;
  const below = bottom + gaps.below;
  const inside = Math.max(top, 0) + GAP;
  const wanted = above >= TOP_ROOM ? above : below <= last ? below : inside;
  return Math.max(0, Math.min(Math.max(wanted, TOP_ROOM), last));
}

/** Which side of its element a bar with its top at `top` is on; neither where it lies over it. */
export function barSide(top: number, height: number, box: Box, view: View): MenuSide | undefined {
  const above = view.y + box.y * view.z;
  if (top + height <= above) return 'above';
  return top >= above + box.height * view.z ? 'below' : undefined;
}

/** Where the bar goes for an element's box (world px), in stage px; null when none of the element is on the stage. */
export function barSpot(
  box: Box,
  view: View,
  stage: BarSize,
  bar: BarSize,
  name?: NameBar,
  tagBelow = false,
): { left: number; top: number } | null {
  const left = view.x + box.x * view.z;
  const top = view.y + box.y * view.z;
  const right = left + box.width * view.z;
  const bottom = top + box.height * view.z;
  if (right <= 0 || left >= stage.width || bottom <= 0 || top >= stage.height) return null;
  const gaps = gapsFor(view.z, tagBelow);
  const at = {
    left: across((left + right) / 2, bar.width, stage.width),
    top: down(top, bottom, bar.height, stage.height, gaps),
  };
  return name ? { ...at, top: clearOfName(at, { top, bottom }, stage, bar, name, view, gaps) } : at;
}
