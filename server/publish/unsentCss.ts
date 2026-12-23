// `canvas publish --unsent-edits`: the edits made on the canvas and not yet sent to Claude, element and design token
// edits, as a stylesheet a picture or a draft can wear, so the people looking see the page with what's being tried. Written from `.canvas/tracked-edits.json`,
// which is the project's and can come from anyone who can change it, so everything that goes into the stylesheet is
// checked first: a value that could end a rule or load something is left out, not cleaned.

import { type Edit, isTokenEdit, type TokenEdit } from '../../src/shared/edit.ts';
import { samePage } from '../../src/shared/paths.ts';
import { isBalanced, isThemeSelector, isTokenName, isTokenValue } from '../../src/shared/tokens.ts';
import type { FrameModel } from '../../src/shell/board.ts';
import { changeKey, type TrackedEdit } from '../../src/shell/edits.ts';
import type { ShadowStyle, TokenValue } from '../screenshot.ts';

/** A stylesheet and how many changes are in it. */
export interface UnsentStyle {
  /** Everything as one stylesheet, for a draft, which runs no script. */
  css: string;
  /** For a picture: the element rules, with the token values apart to be worn by the canvas's preview. */
  elementCss: string;
  tokenValues: TokenValue[];
  /** Rules for inside web components: those of each shadow root together. */
  shadow: ShadowStyle[];
  /** Changes in `css`, and in `shadow`. */
  changes: number;
  shadowChanges: number;
  /** How many of `changes` are a design token's. */
  tokens: number;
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

const isToken = (t: TrackedEdit): t is TrackedEdit & { edit: TokenEdit } => isTokenEdit(t.edit as Edit);

/**
 * Edits that show on this screen: the ordinary ones for its page, and every token's, which belong to the board. A variant
 * keeps its edits to itself, so shows none.
 */
export function editsFor(edits: TrackedEdit[], frame: FrameModel): TrackedEdit[] {
  if (frame.variant) return [];
  const ofPage = (t: TrackedEdit) =>
    t.edit.element !== undefined && samePage(t.edit.element.page, frame.path) && !t.notChosen;
  return edits.filter((t) => t.group === '' && (isToken(t) || ofPage(t)));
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

/**
 * A token's declaration on the root, or on the theme's or body's rule the edit names. The selector goes into the rule's
 * text, so it must be one that closes what it opens, and the value one `tokenValueProblem` accepts.
 */
function tokenValue(t: TrackedEdit & { edit: TokenEdit }): TokenValue | null {
  const { name, selector } = t.edit.token;
  const value = t.values[changeKey(name, null)]?.to;
  const safe = !selector || (isThemeSelector(selector) && safeSelector(selector) && isBalanced(selector));
  if (!safe || !isTokenName(name) || !isTokenValue(value)) return null;
  return { name, value, ...(selector && { selector }) };
}

const tokenRule = ({ name, value, selector = ':root' }: TokenValue): Rule => ({
  hosts: [],
  text: `${selector} { ${name}: ${value} !important; }`,
});

/** The shadow roots' rules, together for each root, in the order the roots were first edited. */
function byRoot(rules: Rule[]): ShadowStyle[] {
  const roots = new Map<string, Rule[]>();
  for (const rule of rules) {
    const key = JSON.stringify(rule.hosts);
    roots.set(key, [...(roots.get(key) ?? []), rule]);
  }
  return [...roots.values()].map((all) => ({ hosts: all[0].hosts, css: all.map((r) => r.text).join('\n') }));
}

/**
 * The token values, the root's base ones before those for a theme or the body: of two `!important` rules that weigh the
 * same, the later wins, which is how a theme's rule shows over `:root` in the page.
 */
function tokenValues(edits: TrackedEdit[]): TokenValue[] {
  const tokens = edits.filter(isToken);
  const ordered = [...tokens.filter((t) => !t.edit.token.selector), ...tokens.filter((t) => t.edit.token.selector)];
  return ordered.map(tokenValue).filter((v): v is TokenValue => v !== null);
}

/** The stylesheets for this screen's edits, in the order they were made; the changes with no safe rule are left out. */
export function unsentStyle(edits: TrackedEdit[], frame: FrameModel): UnsentStyle {
  return styleOf(editsFor(edits, frame));
}

/** The stylesheets for exactly these edits (screenshot_page chooses its own: waitingEdits.ts). */
export function styleOf(edits: TrackedEdit[]): UnsentStyle {
  const values = tokenValues(edits);
  const tokens = values.map(tokenRule);
  const rules = edits.filter((t) => !isToken(t)).flatMap((t) => t.edit.changes.map((c) => ruleFor(t, c)));
  const kept = [...tokens, ...rules.filter((r): r is Rule => r !== null)];
  const inside = kept.filter((r) => r.hosts.length > 0);
  const css = kept.filter((r) => !r.hosts.length).map((r) => r.text);
  return {
    css: css.join('\n'),
    elementCss: css.slice(tokens.length).join('\n'),
    tokenValues: values,
    shadow: byRoot(inside),
    changes: css.length,
    shadowChanges: inside.length,
    tokens: tokens.length,
  };
}
