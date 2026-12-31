// What to ask a project's page about the values its Sass reader couldn't work out (`BootstrapTheme.unread`), and how to
// take the answer into the scale: the class that stands for each value (`p-3`, `fs-4`, `rounded-2`, `text-brand`) is
// tried on the page, and what its property comes to replaces Bootstrap's default for it. A class that did nothing on the
// page leaves the default. Planning and merging only; asking is `classAnswers.ts`, remembering is `useClassProbes.ts`.

import { wellHex } from '../model/colors.ts';
import { MAX_PROBE, PROBE_CLASS, type ProbeAsk } from '../shared/classProbe.ts';
import type { BootstrapRadii, BootstrapTheme, BootstrapUnread } from '../shared/project.ts';
import type { Heard } from './classAnswers.ts';

/** `fs-*` is the size from this window width up; below it the page's own size is scaled down, and is no answer. */
export const FULL_SIZE_FROM = 1200;

/** Bootstrap's spacers `p-0…p-5`, its `fs-1…6` and the sizes of its corners: how many a question can name. */
const SPACER_STEPS = 6;
/** The most theme colours asked about in all. */
const MAX_COLORS = 24;

/** The class that gives each corner size. */
const RADIUS_CLASS: Record<keyof BootstrapRadii, string> = {
  sm: 'rounded-1',
  base: 'rounded-2',
  lg: 'rounded-3',
  xl: 'rounded-4',
  xxl: 'rounded-5',
  pill: 'rounded-pill',
};

/** The classes to ask a page, for what the Sass couldn't be read for. Only what was named; never a sweep. */
export function bootstrapAsks(unread: BootstrapUnread): ProbeAsk[] {
  const asks: ProbeAsk[] = [];
  // `p-0` is nothing in any Sass, so it isn't asked.
  if (unread.spacers) for (let i = 1; i < SPACER_STEPS; i++) asks.push({ cls: `p-${i}`, prop: 'padding-top' });
  for (const n of new Set(unread.fontSizes ?? []))
    if (Number.isInteger(n) && n >= 1 && n <= 6) asks.push({ cls: `fs-${n}`, prop: 'font-size' });
  for (const size of new Set(unread.radii ?? []))
    if (Object.hasOwn(RADIUS_CLASS, size)) asks.push({ cls: RADIUS_CLASS[size], prop: 'border-top-left-radius' });
  const colors = [...new Set(unread.colors ?? [])].filter((name) => PROBE_CLASS.test(`text-${name}`));
  for (const name of colors.slice(0, MAX_COLORS)) asks.push({ cls: `text-${name}`, prop: 'color' });
  return asks;
}

/** Questions of at most `MAX_PROBE` classes each: a project that names many colours is asked a few at a time. */
export function inBatches(asks: readonly ProbeAsk[]): ProbeAsk[][] {
  const batches: ProbeAsk[][] = [];
  for (let i = 0; i < asks.length; i += MAX_PROBE) batches.push(asks.slice(i, i + MAX_PROBE));
  return batches;
}

/** What the page said, as the scale takes it: values in the units its fields use. */
export interface ProbedBootstrap {
  /** `p-0…p-5` in px, a step Bootstrap's default fills where the page said nothing of it. */
  spacers?: number[];
  /** `fs-n` in px, by n. */
  fontSizes?: Record<number, number>;
  radii?: BootstrapRadii;
  colors?: Record<string, string>;
}

/** What came of asking: what the page gave, and the classes it didn't (those stay at Bootstrap's defaults). */
export interface Learned {
  probed: ProbedBootstrap;
  found: string[];
  missed: string[];
}

const px = (value: string | undefined): number | null => (value === undefined ? null : Number.parseFloat(value));

/** Bootstrap's default spacers, 0–5: what a step the page said nothing of stays at. */
const DEFAULT_SPACERS = [0, 4, 8, 16, 24, 48];

/** What a page that answered gave for the asked values, and which classes it gave nothing for. */
export function learned(unread: BootstrapUnread, heard: Heard): Learned {
  const asked = bootstrapAsks(unread);
  const probed: ProbedBootstrap = {};
  const found = asked.filter(({ cls }) => {
    const value = heard.values.get(cls);
    return value !== undefined && takeInto(probed, cls, value, heard.viewport);
  });
  const names = found.map((a) => a.cls);
  return { probed, found: names, missed: asked.map((a) => a.cls).filter((c) => !names.includes(c)) };
}

/** Put one class's value where it belongs; false when it isn't one that can be taken (a size from a narrow window). */
function takeInto(probed: ProbedBootstrap, cls: string, value: string, viewport: number): boolean {
  const n = px(value);
  const fs = /^fs-([1-6])$/.exec(cls)?.[1];
  if (fs) {
    if (n === null || viewport < FULL_SIZE_FROM) return false;
    probed.fontSizes = { ...probed.fontSizes, [Number(fs)]: n };
    return true;
  }
  const size = (Object.keys(RADIUS_CLASS) as Array<keyof BootstrapRadii>).find((k) => RADIUS_CLASS[k] === cls);
  if (size) {
    if (n === null) return false;
    probed.radii = { ...probed.radii, [size]: n };
    return true;
  }
  const color = /^text-(.+)$/.exec(cls)?.[1];
  const hex = color ? wellHex(value) : null;
  if (color && hex) {
    probed.colors = { ...probed.colors, [color]: hex };
    return true;
  }
  const step = /^p-([1-5])$/.exec(cls)?.[1];
  if (step && n !== null) {
    probed.spacers = [...(probed.spacers ?? DEFAULT_SPACERS)];
    probed.spacers[Number(step)] = n;
    return true;
  }
  return false;
}

/**
 * The project's theme with what the page said laid over what the Sass gave: where the Sass was read it wins, and the
 * page fills only what it couldn't.
 */
export function withProbed(theme: BootstrapTheme | undefined, probed: ProbedBootstrap): BootstrapTheme {
  const base = theme ?? {};
  const out: BootstrapTheme = { ...base };
  if (probed.spacers && !base.spacers) out.spacers = probed.spacers;
  if (probed.colors) out.colors = { ...probed.colors, ...base.colors };
  if (probed.radii) out.radii = { ...probed.radii, ...base.radii };
  if (probed.fontSizes) {
    const sizes = [...(base.fontSizes ?? [40, 32, 28, 24, 20, 16])];
    for (const [n, size] of Object.entries(probed.fontSizes)) sizes[Number(n) - 1] = size;
    out.fontSizes = sizes;
  }
  return out;
}

/** The detection note's words for what the page gave, and what it didn't. */
export function noteFor(found: string[], missed: string[], whole = false): string | null {
  if (!found.length && !missed.length) return null;
  const parts = [];
  const why = whole ? 'since no source says what changed' : "whose Sass couldn't be read";
  if (found.length) parts.push(`read from the live page, ${why}: ${found.join(', ')}`);
  if (missed.length) parts.push(`the page gave nothing for ${missed.join(', ')}, which stay at Bootstrap's defaults`);
  return `Bootstrap ${parts.join('; ')}.`;
}

/** The detection note's words for the Tailwind names the page was asked about: which set a colour, and which don't. */
export function colorNote(colors: ReadonlyMap<string, boolean>): string | null {
  if (!colors.size) return null;
  const is = [...colors].filter(([, sets]) => sets).map(([cls]) => cls);
  const isNot = [...colors].filter(([, sets]) => !sets).map(([cls]) => cls);
  const parts = [];
  if (is.length) parts.push(`${is.join(', ')} set${is.length === 1 ? 's' : ''} a colour`);
  if (isNot.length) parts.push(`${isNot.join(', ')} ${isNot.length === 1 ? "doesn't" : "don't"}`);
  return `Tailwind asked the live page about names no theme it read gives: ${parts.join('; ')}.`;
}
