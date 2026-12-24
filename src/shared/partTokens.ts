// Tokens a page declares on part of itself (SPEC.md, "Tokens"): `.card { --pad: 4px }`, `#app { --tone: … }`. The panel
// lists them to be read: such a token means nothing outside the elements its rule reaches, so it is no `LiveToken`, and
// no reference or token edit takes one. A field of an element inside that part can be given one, by the word of the
// page alone (`partTokens` on the selection's snapshot).

import { isTokenName, isTokenValue } from './tokens.ts';

/** The most of them one page reports. */
export const MAX_PARTS = 200;
/** The longest selector one is named by. */
const MAX_PART_SELECTOR = 120;

/** What a selector may not hold to be shown: what ends or opens a rule or comment, and an escaped name (a utility's own). */
const UNSHOWN = /[{};<\\]|\/\*/;

export interface PartToken {
  /** The rule's selector, as the browser writes it. */
  selector: string;
  name: string;
  /** The text of the declaration. */
  declared: string;
  /** What it comes to there, when the text says something else (`var(--brand)`) and every element agrees. */
  value?: string;
  /** The colour it comes to, where the browser says it is one the text doesn't show. */
  color?: string;
}

/** What one read of a page found: the declarations, and whether it stopped before it had looked at them all. */
export interface PartReport {
  list: PartToken[];
  more: boolean;
}

export const isPartSelector = (v: unknown): v is string =>
  typeof v === 'string' && v.trim().length > 0 && v.length <= MAX_PART_SELECTOR && !UNSHOWN.test(v);

const optionalValue = (v: unknown): boolean => v === undefined || isTokenValue(v);

function isPartToken(v: unknown): v is PartToken {
  if (typeof v !== 'object' || v === null) return false;
  const t = v as Record<string, unknown>;
  return (
    isPartSelector(t.selector) &&
    isTokenName(t.name) &&
    isTokenValue(t.declared) &&
    optionalValue(t.value) &&
    optionalValue(t.color)
  );
}

export function isPartReport(v: unknown): v is PartReport {
  if (typeof v !== 'object' || v === null) return false;
  const { list, more } = v as Record<string, unknown>;
  return typeof more === 'boolean' && isPartList(list);
}

/** The tokens of the parts of the page an element is in, as its snapshot carries them. */
export const isPartList = (v: unknown): v is PartToken[] =>
  Array.isArray(v) && v.length <= MAX_PARTS && v.every(isPartToken);
