// What a token's name says it's for, and a field's tokens split by it: the ones named for the field, and the rest. It
// only orders a list. Names are read by their words, so a token with a name of no known use is simply one of the rest.

import { isRaw } from './tokenLayers.ts';
import type { TokenChoice } from './tokenRows.ts';

export type SizeUse = 'radius' | 'space' | 'text' | 'leading' | 'border';
export type ColorUse = 'text' | 'fill' | 'border';

/** A name's words in lower case: split at `-` and `_`, at a capital after a small letter, and before a number. */
const wordsOf = (name: string): string[] =>
  name
    .replace(/([a-z0-9])([A-Z])/g, '$1 $2')
    .replace(/([a-zA-Z])([0-9])/g, '$1 $2')
    .toLowerCase()
    .split(/[-_\s]+/)
    .filter(Boolean);

const SIZE_WORDS: Record<Exclude<SizeUse, 'leading'>, readonly string[]> = {
  radius: ['radius', 'radii', 'rounded', 'corner', 'corners'],
  space: ['space', 'spacing', 'gap', 'gutter', 'padding', 'pad', 'margin', 'inset'],
  text: ['text', 'font', 'type', 'fs'],
  border: ['border', 'stroke', 'outline'],
};

/** Tailwind 4's own prefixes, which there are the rule: a name starting with one is for that alone. */
const PREFIXES: Record<string, SizeUse> = { radius: 'radius', spacing: 'space', text: 'text' };

const followedBy = (words: string[], first: string, second: string) =>
  words.some((w, i) => w === first && words[i + 1] === second);

/** Letter spacing and font weight are sizes of no field here. */
const isUnused = (words: string[]) =>
  words.includes('tracking') ||
  words.includes('weight') ||
  followedBy(words, 'letter', 'spacing') ||
  followedBy(words, 'word', 'spacing');

const isLeading = (words: string[]) =>
  words.includes('leading') || words.includes('lh') || followedBy(words, 'line', 'height');

/** Every use with a word in the name. A border radius is a radius, not a border width. */
function usesByWord(words: string[]): SizeUse[] {
  const uses = (Object.keys(SIZE_WORDS) as (keyof typeof SIZE_WORDS)[]).filter((use) =>
    SIZE_WORDS[use].some((w) => words.includes(w)),
  );
  return uses.includes('radius') ? uses.filter((use) => use !== 'border') : uses;
}

export function sizeUses(name: string): SizeUse[] {
  const words = wordsOf(name);
  if (isUnused(words)) return [];
  if (isLeading(words)) return ['leading'];
  const prefix = Object.hasOwn(PREFIXES, words[0] ?? '') ? PREFIXES[words[0]] : undefined;
  return prefix ? [prefix] : usesByWord(words);
}

const COLOR_WORDS: Record<ColorUse, readonly string[]> = {
  text: ['text', 'fg'],
  fill: ['background', 'bg', 'surface', 'fill'],
  border: ['border', 'stroke', 'outline', 'divider', 'line'],
};

export function colorUses(name: string): ColorUse[] {
  const words = wordsOf(name);
  // What goes on something is its text, whatever that something is.
  if (words.includes('on') || words.includes('foreground')) return ['text'];
  return (Object.keys(COLOR_WORDS) as ColorUse[]).filter((use) => COLOR_WORDS[use].some((w) => words.includes(w)));
}

export interface Scoped {
  /** The heading over the tokens that fit: `Radius`. */
  title: string;
  fits: TokenChoice[];
  /** Those that fit but are raw values, which others point at: after the ones that say what they are for. */
  raw: TokenChoice[];
  /** `Other sizes` or `Other colours`. */
  otherTitle: string;
  others: TokenChoice[];
}

interface Field {
  is: (prop: string) => boolean;
  title: string;
  fits: (name: string) => boolean;
  otherTitle: string;
}

const sizeField = (is: Field['is'], use: SizeUse, title: string): Field => ({
  is,
  title,
  fits: (name) => sizeUses(name).includes(use),
  otherTitle: 'Other sizes',
});

const colorField = (prop: string, use: ColorUse, title: string): Field => ({
  is: (p) => p === prop,
  title,
  fits: (name) => colorUses(name).includes(use),
  otherTitle: 'Other colours',
});

const FIELDS: readonly Field[] = [
  sizeField((p) => p.endsWith('radius'), 'radius', 'Radius'),
  sizeField((p) => p === 'gap' || p.startsWith('padding') || p.startsWith('margin'), 'space', 'Spacing'),
  sizeField((p) => p === 'font-size', 'text', 'Text size'),
  sizeField((p) => p === 'line-height', 'leading', 'Line height'),
  sizeField((p) => p === 'border-width', 'border', 'Border width'),
  colorField('color', 'text', 'Text colours'),
  colorField('background-color', 'fill', 'Background colours'),
  colorField('border-color', 'border', 'Border colours'),
];

const fieldOf = (prop: string | undefined) => (prop === undefined ? undefined : FIELDS.find((f) => f.is(prop)));

/** Whether a token is named for what this property's field takes. */
export const fitsField = (prop: string, name: string): boolean => !!fieldOf(prop)?.fits(name);

/** Named for the field, or a raw value that a token named for it points at. */
const isFor = (field: Field, c: TokenChoice): boolean =>
  // One the element's page doesn't declare is never put forward.
  !c.elsewhere && (field.fits(c.name) || (isRaw(c) && !!c.usedBy?.some(field.fits)));

export interface Section {
  title: string;
  rows: TokenChoice[];
}

/** The headings of a colour list, those with rows: another page's tokens come after all of this one's. */
export function colorSections({ title, fits, otherTitle, others, raw }: Scoped): Section[] {
  const sections = [
    { title, rows: fits },
    { title: otherTitle, rows: others },
    { title: 'Used by other tokens', rows: raw },
  ].map((s) => ({ title: s.title, rows: s.rows.filter((c) => !c.elsewhere) }));
  const elsewhere = [...fits, ...others, ...raw].filter((c) => c.elsewhere);
  return [...sections, { title: 'Other pages', rows: elsewhere }].filter((s) => s.rows.length > 0);
}

/** For a colour field no token is named for: the raw values after the rest. Null where there's nothing to part. */
function rawLast(choices: readonly TokenChoice[], field: Field): Scoped | null {
  const raw = choices.filter((c) => isRaw(c) && !c.elsewhere);
  const fits = choices.filter((c) => !raw.includes(c));
  if (field.otherTitle !== 'Other colours' || !raw.length || !fits.length) return null;
  return { title: 'Colours', fits, raw, otherTitle: field.otherTitle, others: [] };
}

/** A field's tokens in groups, or null where the list stays as one. Each keeps the order given. */
export function scoped(choices: readonly TokenChoice[], prop: string | undefined): Scoped | null {
  const field = fieldOf(prop);
  if (!field) return null;
  const named = choices.filter((c) => isFor(field, c));
  const meant = named.filter((c) => !isRaw(c));
  // With nothing but raw values to fit the field, they are the ones that fit.
  const fits = meant.length ? meant : named;
  if (!fits.length) return rawLast(choices, field);
  if (fits.length === choices.length) return null;
  const raw = meant.length ? named.filter(isRaw) : [];
  const others = choices.filter((c) => !isFor(field, c));
  return { title: field.title, fits, raw, otherTitle: field.otherTitle, others };
}
