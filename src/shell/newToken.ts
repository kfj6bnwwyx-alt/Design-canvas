// What a new colour token is called, how its colour is written and which file Claude is asked to add it to, from the
// tokens the project has (docs/plan-controls-step-4.md). Plain functions; nothing is read from the page here.

import { pointsAt, referenceProblem, typedReference } from '../model/tokenRefs.ts';
import type { PartToken } from '../shared/partTokens.ts';
import { TOKEN_NAME } from '../shared/tokens.ts';
import type { TripletFn } from '../shared/tripletColors.ts';
import { type ColorFormat, colorSource, elementFormat } from './colorFormat.ts';
import { isDefaultColor } from './tailwindColors.ts';
import type { TokenRow } from './tokenRows.ts';

export interface TokenHome {
  rows: readonly TokenRow[];
  /** Where each token is declared in the project (the context's `tokenFiles`). */
  files: Record<string, string[]>;
  tailwind?: 3 | 4;
  /** The project has Sass variables. */
  sass?: boolean;
  /** The tokens the page declares on part of itself. */
  parts?: readonly PartToken[];
}

/**
 * The colour tokens that say how the project writes and names colours: literal ones, the project's own where a file of
 * it declares any, else the page's.
 */
function colorTokens({ rows, files }: TokenHome): TokenRow[] {
  const literal = rows.filter((r) => r.group === 'colors' && !r.pointsAt);
  const own = literal.filter((r) => files[r.name]?.length);
  return own.length ? own : literal;
}

/** The format a triplet's function stands for, as a whole colour: a new token is never a triplet, so `var()` of it is a colour. */
const OF_TRIPLET: Record<TripletFn, ColorFormat> = {
  hsl: 'hsl',
  hwb: 'hsl',
  rgb: 'hex',
  oklch: 'oklch',
  oklab: 'oklch',
  lab: 'oklch',
  lch: 'oklch',
};

const formatIn = ({ triplet, value, look }: TokenRow): ColorFormat =>
  triplet ? OF_TRIPLET[triplet] : elementFormat(look ?? value, colorSource(value));

/** The most frequent of a list, the first listed on a tie. */
function mostOf<T>(list: readonly T[]): T | undefined {
  const counts = new Map<T, number>();
  for (const item of list) counts.set(item, (counts.get(item) ?? 0) + 1);
  let best: T | undefined;
  for (const [item, n] of counts) if (best === undefined || n > (counts.get(best) as number)) best = item;
  return best;
}

export const newTokenFormat = (home: TokenHome): ColorFormat => mostOf(colorTokens(home).map(formatIn)) ?? 'oklch';

/** Every start of a name that ends in `-`: `--brand-` of `--brand-red`. */
const startsOf = (name: string): string[] =>
  [...name.matchAll(/-/g)].map((m) => name.slice(0, m.index + 1)).filter((start) => start.length > 2);

/** The frameworks' own variables: no new token is named as one of theirs. */
const FRAMEWORKS = /^--(bs|tw)-/;

/** What a new name starts with: Tailwind 4's `--color-`, else what more than half the colour tokens start with. */
export function namePrefix(home: TokenHome): string {
  if (home.tailwind === 4) return '--color-';
  const names = colorTokens(home).map((r) => r.name);
  const counts = new Map<string, number>();
  for (const start of names.flatMap(startsOf)) counts.set(start, (counts.get(start) ?? 0) + 1);
  const shared = [...counts].filter(([start, n]) => n >= 2 && n * 2 > names.length && !FRAMEWORKS.test(start));
  return shared.map(([start]) => start).sort((a, b) => b.length - a.length)[0] ?? '--';
}

/** A typed name as a custom property's: two dashes in front, and a dash for each run of spaces. */
export const cleanName = (typed: string): string => `--${typed.trim().replace(/^-+/, '').replace(/\s+/g, '-')}`;

const isTailwinds = (name: string): boolean =>
  name.startsWith('--color-') && isDefaultColor(name.slice('--color-'.length), true);

/**
 * What a new token that points at another is declared as, from what was typed (`--clay` or `var(--clay)`), or why it
 * can't point there.
 */
export function pointerValue(name: string, typed: string, { rows }: TokenHome): { to: string } | { problem: string } {
  const reference = typedReference(typed.trim());
  const target = pointsAt(reference ?? undefined);
  if (!reference || !target) return { problem: 'Type a token’s name, as --name.' };
  const texts = new Map(rows.map((r) => [r.name, r.pointsAt ? `var(${r.pointsAt})` : r.value]));
  const problem = referenceProblem(name, target, texts);
  if (problem) return { problem };
  if (holdsNumbers(target, byName(rows))) return { problem: `${target} holds numbers, not a colour.` };
  if (rows.find((r) => r.name === target)?.group !== 'colors') return { problem: `${target} isn’t a colour.` };
  return { to: reference };
}

const byName = (rows: readonly TokenRow[]): ReadonlyMap<string, TokenRow> => new Map(rows.map((r) => [r.name, r]));

/** Whether a token, or what it comes to through what it points at, is a bare triplet: `var()` of it is no colour. */
function holdsNumbers(name: string, rows: ReadonlyMap<string, TokenRow>): boolean {
  const seen = new Set<string>();
  let row = rows.get(name);
  while (row && !seen.has(row.name)) {
    if (row.triplet) return true;
    seen.add(row.name);
    row = row.pointsAt ? rows.get(row.pointsAt) : undefined;
  }
  return false;
}

/** The colour tokens a new one can point at. */
export function pointTargets({ rows }: TokenHome): string[] {
  const all = byName(rows);
  return rows.filter((r) => r.group === 'colors' && !holdsNumbers(r.name, all)).map((r) => r.name);
}

/** Why a token the page has can't be pointed at `target`, where one holds bare numbers and the other a whole colour. */
export function kindProblem(name: string, target: string, rows: readonly TokenRow[]): string | null {
  const all = byName(rows);
  const numbers = holdsNumbers(name, all);
  const theirs = holdsNumbers(target, all);
  const to = all.get(target);
  if (numbers)
    return !theirs && to?.group === 'colors' ? `${target} is a whole colour, and ${name} holds numbers.` : null;
  return theirs && all.get(name)?.group === 'colors' ? `${target} holds numbers, not a colour.` : null;
}

/** Why a name can't be a new token's, or null. `taken`: the tokens with a waiting edit. */
export function nameProblem(name: string, home: TokenHome, taken: ReadonlySet<string>): string | null {
  if (name === '--' || name === namePrefix(home)) return 'Type a name.';
  if (!TOKEN_NAME.test(name)) return 'Use letters, numbers, - and _ only, up to 100.';
  if (name.startsWith('--tw-')) return 'Names that start with --tw- are Tailwind’s own.';
  if (taken.has(name) || Object.hasOwn(home.files, name) || home.rows.some((r) => r.name === name)) {
    return `There is already a token called ${name}.`;
  }
  return declaredOnPart(name, home) ?? tailwindsOwn(name, home);
}

/** A part's own declaration would override the new one there. */
function declaredOnPart(name: string, { parts }: TokenHome): string | null {
  const part = parts?.find((p) => p.name === name);
  return part ? `${name} is already declared on ${part.selector}, part of the page.` : null;
}

/**
 * Tailwind 4's theme namespaces but for `color`: a token named in one is read as that and not as a colour. Longest
 * first, so `--font-weight-x` is named as `--font-weight`'s and not as `--font`'s.
 */
const NOT_COLOURS = [
  'animate',
  'aspect',
  'blur',
  'breakpoint',
  'container',
  'default',
  'drop-shadow',
  'ease',
  'font',
  'font-weight',
  'inset-shadow',
  'leading',
  'perspective',
  'radius',
  'shadow',
  'spacing',
  'text',
  'text-shadow',
  'tracking',
].sort((a, b) => b.length - a.length);

/** Why Tailwind 4 has the name already, or would read it as something other than a colour. */
function tailwindsOwn(name: string, home: TokenHome): string | null {
  if (home.tailwind !== 4) return null;
  const namespace = NOT_COLOURS.find((n) => name === `--${n}` || name.startsWith(`--${n}-`));
  // `--text-color-x` and `--text-decoration-color-x` are colours to Tailwind, not text sizes.
  if (namespace && !/^--text-(decoration-)?color-/.test(name)) {
    return `Tailwind reads --${namespace} names as its own, not as colours.`;
  }
  // Adding it would change every class of that colour, whether or not the page shows one.
  return isTailwinds(name) ? `Tailwind already has ${name}.` : null;
}

/** The file Claude is asked to add a colour token to: the one declaring the most of them, if any does. */
export function addTo(home: TokenHome): string | undefined {
  return mostOf(colorTokens(home).flatMap((r) => home.files[r.name] ?? []));
}

/** What a usable name, or the project's setup, means for the token once added; null when there's nothing to say. */
export function nameNote(name: string, { tailwind, sass }: TokenHome): string | null {
  if (tailwind === 4) {
    if (name.startsWith('--color-')) return null;
    return `Start it with --color- to get classes such as bg-${name.slice(2)}.`;
  }
  if (tailwind === 3) return 'Added to :root, not to your Tailwind config.';
  return sass ? 'Added to :root, not to your Sass variables.' : null;
}
