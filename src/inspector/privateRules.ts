// A page's stylesheet can say what a marked element doesn't: `#jane-doe::after { content: "Jane Doe" }`. Where a rule
// is for what is marked private and nothing else, a snapshot has its texts as blocks and its addresses taken out, and
// a selector that goes by an id or an attribute left out with it: what it named isn't on the masked element any more.
// A rule that is for anything else too is the page's own look, and stays as it is.

import { maskText } from '../shared/privacy.ts';
import { mapCssUrls, RawCss } from './cssUrls.ts';
import { underPrivate } from './pagePrivate.ts';

const STATES = /:(hover|active|visited|link|focus(-within|-visible)?|target)\b/g;
const PSEUDO = /::[\w-]+(\([^)]*\))?|:(before|after|first-line|first-letter)\b/g;
/** A string, or a font's name, which is no one's: the first of them wins, so a string with `font:` in it is a string. */
const STRINGS = /"(?:[^"\\]|\\.)*"|'(?:[^'\\]|\\.)*'|\bfont(?:-family)?\s*:[^;}]*/g;

/** The strings of a rule as blocks, and its addresses as `none`. */
export const quietCss = (css: string): string =>
  mapCssUrls(css, () => new RawCss('none')).replace(STRINGS, (s) =>
    s.startsWith('f') ? s : s[0] + maskText(s.slice(1, -1)).replace(/ /g, ' ') + s[0],
  );

/** Whether everything the selector finds in the tree now, in any state, is marked: false where it finds nothing. */
function onlyPrivate(selector: string, root: ParentNode): boolean {
  try {
    const bare = selector
      .replace(PSEUDO, '')
      .replace(STATES, '')
      // What only asked for a state asks for nothing now: `:not(:hover)`.
      .replace(/:(not|is|where)\([\s,]*\)/g, '')
      .replace(/(^|[\s,>+~])(?=$|[,>+~])/g, '$1*');
    const found = [...root.querySelectorAll(bare)];
    return found.length > 0 && found.every(underPrivate);
  } catch {
    return false;
  }
}

const NAMED = /[#[]/;

/** The rule with its texts quiet, for those of its selectors that name nothing; empty when each does. */
function quietRule(rule: CSSStyleRule): string {
  const { cssText, selectorText } = rule;
  if (!NAMED.test(selectorText)) return quietCss(cssText);
  const kept = selectorText.split(/,(?![^([]*[)\]])/).filter((s) => !NAMED.test(s));
  if (!kept.length || !cssText.startsWith(selectorText)) return '';
  return kept.join(',') + quietCss(cssText.slice(selectorText.length));
}

/** A nested rule's selector as one that can be looked for by itself. */
function whole(selector: string, around: string | null): string {
  if (around === null) return selector;
  return selector.includes('&') ? selector.replaceAll('&', `:is(${around})`) : `:is(${around}) ${selector}`;
}

const saysSomething = ({ cssText, selectorText }: CSSStyleRule): boolean =>
  NAMED.test(selectorText) || quietCss(cssText) !== cssText;

/** A rule as a snapshot writes it, of a stylesheet that is for `root`; all of it quiet where the root is in a mark. */
export function ruleWithoutPrivate(
  rule: CSSRule,
  root: ParentNode,
  all: boolean,
  around: string | null = null,
): string {
  const selector = 'selectorText' in rule ? whole((rule as CSSStyleRule).selectorText, around) : null;
  if (selector !== null) {
    const style = rule as CSSStyleRule;
    if (saysSomething(style) && (all || onlyPrivate(selector, root))) return quietRule(style);
  }
  return withInner(rule, (inner) => ruleWithoutPrivate(inner, root, all, selector ?? around));
}

/** A rule with each of those in it (an `@media`'s, a nested one's) written by `write`. */
function withInner(rule: CSSRule, write: (inner: CSSRule) => string): string {
  let text = rule.cssText;
  for (const inner of Array.from((rule as CSSGroupingRule).cssRules ?? [])) {
    const was = inner.cssText;
    const now = write(inner);
    if (now === was) continue;
    // Written some other way inside its group than by itself: then none of the group's texts are kept.
    if (!text.includes(was)) return quietCss(text);
    text = text.replace(was, () => now);
  }
  return text;
}
