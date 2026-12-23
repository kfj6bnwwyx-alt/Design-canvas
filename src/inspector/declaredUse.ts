// Which design token each value of an element comes from, for the inspector that only reads (SPEC.md, "Tokens on an
// element"). Nothing is tried on the element, as `usedTokens.ts` does: a token is named only where the declarations
// say so for certain. Every declaration that reaches the element and sets the property is weighed as the cascade
// would, and the winner names a token when it is one `var()` the element has a value for. Where the winner can't be
// known (a rule the walk doesn't evaluate, an unreadable sheet, a walk cut short) no token is named.

import { STYLE_PROPS, type StyleProp } from '../shared/protocol.ts';
import { tokenUse } from '../shared/tokens.ts';
import { type Standing, winnerOf } from './cascade.ts';
import { type Matched, matchingReport } from './matchingStyles.ts';
import type { Weight } from './specificity.ts';
import { partsFor, sourcesOf } from './tokenSources.ts';

/** The most rules one element's walk looks at, as `usedTokens.ts` has it. */
const MAX_RULES = 20_000;

/** Other properties that set the same value, read to know a declaration wins though it names no token. */
const RIVALS: Partial<Record<StyleProp, readonly string[]>> = {
  'padding-top': ['padding-block-start'],
  'padding-bottom': ['padding-block-end'],
  'padding-left': ['padding-inline-start'],
  'padding-right': ['padding-inline-end'],
  'margin-top': ['margin-block-start'],
  'margin-bottom': ['margin-block-end'],
  'margin-left': ['margin-inline-start'],
  'margin-right': ['margin-inline-end'],
  width: ['inline-size'],
  height: ['block-size'],
  'border-radius': [
    'border-top-left-radius',
    'border-top-right-radius',
    'border-bottom-right-radius',
    'border-bottom-left-radius',
  ],
  overflow: ['overflow-x', 'overflow-y'],
};

export interface DeclaredEnv {
  matched: (el: Element) => { found: Matched[]; complete: boolean };
  /** Whether the token has a value on the element that `prop` takes. */
  takes: (el: Element, prop: StyleProp, name: string) => boolean;
}

const pageEnv: DeclaredEnv = {
  matched: (el) => matchingReport(el, MAX_RULES),
  takes: (el, prop, name) => {
    const value = getComputedStyle(el).getPropertyValue(name).trim();
    return value !== '' && CSS.supports(prop, value);
  },
};

/** A declaration that sets a property: its place in the cascade, and the token it names, if it is one. */
interface Setting extends Standing {
  name: string | null;
  unsure: boolean;
}

/** Inline normal declarations beat every rule's normal ones. */
const INLINE: Weight = [Number.MAX_SAFE_INTEGER, 0, 0];

/** How a block sets the property: by itself or a shorthand, naming a token, or by any other means. Null when it doesn't. */
function setting(block: Omit<Matched, 'selector'>, prop: StyleProp, order: number): Setting | null {
  const { style, weight, layer, host } = block;
  const own = [...sourcesOf(prop), ...(RIVALS[prop] ?? []), 'all'].find((p) => style.getPropertyValue(p));
  if (!own) return null;
  const value = style.getPropertyValue(own);
  const [part] = sourcesOf(prop).includes(own) ? partsFor(prop, own, value) : [];
  const use = part ? tokenUse(part, true) : null;
  const important = style.getPropertyPriority(own) === 'important';
  return { name: use?.name ?? null, unsure: !!block.unsure, weight, layer, host, important, order };
}

function inline(el: Element, prop: StyleProp): Setting | null {
  const style = (el as HTMLElement).style;
  return style ? setting({ style, weight: INLINE, layer: [] }, prop, Number.MAX_SAFE_INTEGER) : null;
}

/** For each style prop whose value certainly comes from one custom property, that property's name. */
export function declaredUse(el: Element, env: DeclaredEnv = pageEnv): Partial<Record<StyleProp, string>> {
  const { found, complete } = env.matched(el);
  const used: Partial<Record<StyleProp, string>> = {};
  if (!complete) return used;
  for (const prop of STYLE_PROPS) {
    const all = [...found.map((block, i) => setting(block, prop, i)), inline(el, prop)].filter(
      (s): s is Setting => s !== null,
    );
    const name = all.some((s) => s.unsure) ? null : winnerOf(all)?.name;
    if (name && env.takes(el, prop, name)) used[prop] = name;
  }
  return used;
}
