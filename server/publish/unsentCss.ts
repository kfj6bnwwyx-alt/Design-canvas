// `canvas publish --unsent-edits`: the edits made on the canvas and not yet sent to Claude, as a stylesheet a picture or a
// draft can wear, so the people looking see the page with what's being tried. Written from `.canvas/tracked-edits.json`,
// which is the project's and can come from anyone who can change it, so everything that goes into the stylesheet is
// checked first: a value that could end a rule or load something is left out, not cleaned.

import { samePage } from '../../src/shared/paths.ts';
import type { FrameModel } from '../../src/shell/board.ts';
import { changeKey, type TrackedEdit } from '../../src/shell/edits.ts';

/** A stylesheet and how many changes are in it. */
export interface UnsentStyle {
  css: string;
  changes: number;
}

const PROPERTY = /^-?[a-z][a-z-]{0,60}$/;
/** What a media query is made of: a feature, a number, a unit, a keyword; nothing that opens or ends a block. */
const MEDIA = /^[\w\s():,.\-/]{1,200}$/;
/** A selector as the canvas writes one: tags, classes, ids, attributes, pseudo-classes, combinators, an escaped class (`md\\:p-4`). */
const SELECTOR = /^[^{};<@]{1,1000}$/;
/** A value that could end the rule, open another, or fetch something. */
const UNSAFE_VALUE = /[{};<>@\\]|url\s*\(|image-set|expression|\/\*|!/i;

export const safeProperty = (prop: string): boolean => PROPERTY.test(prop);
export const safeMedia = (media: string): boolean => MEDIA.test(media) && !/[{}]/.test(media);
/** A selector through a shadow root (`host >>> inner`) can't be written as one rule. */
export const safeSelector = (selector: string): boolean =>
  SELECTOR.test(selector) && !selector.includes(' >>> ') && !selector.includes('/*') && !selector.endsWith('\\');
export const safeValue = (value: string): boolean =>
  value.length > 0 && value.length <= 500 && !UNSAFE_VALUE.test(value);

/**
 * Edits that show on this screen: the ordinary ones for its page. A variant keeps its edits to itself, so shows none.
 * A token's edit shows on none: a published board carries element edits only (SPEC.md, "Tokens").
 */
export function editsFor(edits: TrackedEdit[], frame: FrameModel): TrackedEdit[] {
  if (frame.variant) return [];
  return edits.filter(
    (t) => t.group === '' && !t.notChosen && t.edit.element !== undefined && samePage(t.edit.element.page, frame.path),
  );
}

function ruleFor(edit: TrackedEdit, change: TrackedEdit['edit']['changes'][number]): string | null {
  const value = edit.values[changeKey(change.prop, change.media)]?.to;
  const selector = edit.edit.element?.selector;
  if (
    selector === undefined ||
    value === undefined ||
    !safeValue(value) ||
    !safeProperty(change.prop) ||
    !safeSelector(selector)
  )
    return null;
  if (change.media !== undefined && !safeMedia(change.media)) return null;
  const rule = `${selector} { ${change.prop}: ${value} !important; }`;
  return change.media === undefined ? rule : `@media ${change.media} { ${rule} }`;
}

/** The stylesheet for this screen's edits, in the order they were made; the changes with no safe rule are left out. */
export function unsentStyle(edits: TrackedEdit[], frame: FrameModel): UnsentStyle {
  const rules = editsFor(edits, frame).flatMap((t) => t.edit.changes.map((c) => ruleFor(t, c)));
  const kept = rules.filter((r): r is string => r !== null);
  return { css: kept.join('\n'), changes: kept.length };
}
