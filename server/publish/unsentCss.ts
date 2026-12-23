// `canvas publish --unsent-edits`: the edits made on the canvas and not yet sent to Claude, as a stylesheet a picture or a
// draft can wear, so the people looking see the page with what's being tried. Written from `.canvas/tracked-edits.json`,
// which is the project's and can come from anyone who can change it, so everything that goes into the stylesheet is
// checked first: a value that could end a rule or load something is left out, not cleaned.

import { samePage } from '../../src/shared/paths.ts';
import type { FrameModel } from '../../src/shell/board.ts';
import { changeKey, type TrackedEdit } from '../../src/shell/edits.ts';
import type { ShadowStyle } from '../screenshot.ts';

/** A stylesheet and how many changes are in it. */
export interface UnsentStyle {
  css: string;
  /** Rules for inside web components: those of each shadow root together. */
  shadow: ShadowStyle[];
  /** Changes in `css`, and in `shadow`. */
  changes: number;
  shadowChanges: number;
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
/** One selector of the page or of a shadow root. A path through shadow roots is split before it comes here. */
export const safeSelector = (selector: string): boolean =>
  SELECTOR.test(selector) && !selector.includes('>>>') && !selector.includes('/*') && !selector.endsWith('\\');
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

interface Rule {
  /** The shadow hosts the rule's selector is reached through; none for one of the document's. */
  hosts: string[];
  text: string;
}

function ruleFor(edit: TrackedEdit, change: TrackedEdit['edit']['changes'][number]): Rule | null {
  const value = edit.values[changeKey(change.prop, change.media)]?.to;
  const path = edit.edit.element?.selector.split(' >>> ');
  if (!path || value === undefined || !safeValue(value) || !safeProperty(change.prop) || !path.every(safeSelector))
    return null;
  if (change.media !== undefined && !safeMedia(change.media)) return null;
  const rule = `${path.at(-1)} { ${change.prop}: ${value} !important; }`;
  const text = change.media === undefined ? rule : `@media ${change.media} { ${rule} }`;
  return { hosts: path.slice(0, -1), text };
}

/** The shadow roots' rules, together for each root, in the order the roots were first edited. */
function byRoot(rules: Rule[]): ShadowStyle[] {
  const roots = new Map<string, Rule[]>();
  for (const rule of rules) {
    const key = JSON.stringify(rule.hosts);
    roots.set(key, [...(roots.get(key) ?? []), rule]);
  }
  return [...roots.values()].map((all) => ({ hosts: all[0].hosts, css: all.map((r) => r.text).join('\n') }));
}

/** The stylesheets for this screen's edits, in the order they were made; the changes with no safe rule are left out. */
export function unsentStyle(edits: TrackedEdit[], frame: FrameModel): UnsentStyle {
  return styleOf(editsFor(edits, frame));
}

/** The stylesheets for exactly these edits (screenshot_page chooses its own: waitingEdits.ts). */
export function styleOf(edits: TrackedEdit[]): UnsentStyle {
  const rules = edits.flatMap((t) => t.edit.changes.map((c) => ruleFor(t, c)));
  const kept = rules.filter((r): r is Rule => r !== null);
  const inside = kept.filter((r) => r.hosts.length > 0);
  const css = kept.filter((r) => !r.hosts.length).map((r) => r.text);
  return { css: css.join('\n'), shadow: byRoot(inside), changes: css.length, shadowChanges: inside.length };
}
