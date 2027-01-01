import { wellHex } from '../../src/model/colors.ts';
import type { BootstrapRadii, BootstrapTheme, BootstrapUnread } from '../../src/shared/project.ts';
import { goThrough } from '../readBudget.ts';
import { COLOR_NAMES } from './bootstrapColors.ts';
import { FS_DEFAULT } from './bootstrapSizes.ts';
import type { BootstrapReading } from './bootstrapTheme.ts';
import { compiledSheets, newest } from './compiledSheets.ts';
import { CompiledUtilities } from './compiledUtilities.ts';
import { SassScope } from './sassScope.ts';
import { toPx } from './themeCss.ts';

// The values a project's Sass sets with something the reader can't work out (`darken($blue, 10%)`), taken from the CSS
// its build made of them. What the Sass itself says always wins; what the compiled CSS doesn't settle is left for the
// live page: a class it lacks, a value two sheets disagree on, and one that is Bootstrap's own, which says no more than
// the default does and may come from an unmodified Bootstrap kept beside the project's.

/** The classes a value was taken from, and the sheets it was in. */
export interface FromCompiled {
  classes: string[];
  sheets: string[];
}

const RADIUS_CLASSES: Record<keyof BootstrapRadii, { cls: string; own: number }> = {
  sm: { cls: 'rounded-1', own: 4 },
  base: { cls: 'rounded-2', own: 6 },
  lg: { cls: 'rounded-3', own: 8 },
  xl: { cls: 'rounded-4', own: 16 },
  xxl: { cls: 'rounded-5', own: 32 },
  pill: { cls: 'rounded-pill', own: 800 },
};
const SPACERS = [0, 4, 8, 16, 24, 48];
const DEFAULTS = new SassScope([]);

interface Sheet {
  name: string;
  css: CompiledUtilities;
}

/** The value the sheets that give one agree on, with the sheets; null when none does or they differ. */
class Finder {
  readonly classes: string[] = [];
  readonly sheets = new Set<string>();

  constructor(private readonly all: Sheet[]) {}

  /** `own` is Bootstrap's value, which is no evidence. */
  agreed<T>(classes: string[], own: T | undefined, read: (css: CompiledUtilities) => T | null): T | null {
    const said = this.all.flatMap(({ name, css }) => {
      const value = read(css);
      return value === null || JSON.stringify(value) === JSON.stringify(own) ? [] : [{ name, value }];
    });
    if (!said.length || new Set(said.map((s) => JSON.stringify(s.value))).size > 1) return null;
    this.classes.push(...classes);
    this.sheets.add(said[0].name);
    return said[0].value;
  }
}

const length = (css: CompiledUtilities, cls: string, prop: string): number | null => {
  const px = toPx(css.value(cls, prop) ?? '');
  return px === null ? null : Math.round(px * 1000) / 1000;
};

/** `p-0`, `p-1`… for as far as they go; null when a sheet has fewer than Bootstrap's own, as one with unused classes taken out. */
function spacersOf(css: CompiledUtilities): number[] | null {
  const list = [0];
  for (let n = length(css, 'p-1', 'padding'); n !== null; n = length(css, `p-${list.length}`, 'padding')) list.push(n);
  return list.length < SPACERS.length ? null : list;
}

/** A theme colour from its text class, else from the variable Bootstrap writes for each one. */
function colorOf(css: CompiledUtilities, name: string): string | null {
  const value = css.value(`text-${name}`, 'color') ?? css.root.get(`--bs-${name}`) ?? '';
  return wellHex(value);
}

/** The colours made from a `$theme-colors` the reader could make nothing of: each has a class and its channels on the root. */
const themeColorNames = (sheets: Sheet[]): string[] =>
  sheets.flatMap(({ css }) =>
    css
      .classes()
      .filter((cls) => cls.startsWith('text-') && css.root.has(`--bs-${cls.slice(5)}-rgb`))
      .map((cls) => cls.slice(5)),
  );

function takeColors(find: Finder, names: string[]): Record<string, string> {
  const colors: Record<string, string> = {};
  for (const name of new Set(names)) {
    const own = DEFAULTS.colorOf(name);
    const color = find.agreed([`text-${name}`], own.ok ? own.value : undefined, (css) => colorOf(css, name));
    if (color) colors[name] = color;
  }
  return colors;
}

function takeRadii(find: Finder, asked: Array<keyof BootstrapRadii>): BootstrapRadii {
  const radii: BootstrapRadii = {};
  for (const size of asked) {
    const { cls, own } = RADIUS_CLASSES[size];
    const px = find.agreed([cls], own, (css) => length(css, cls, 'border-radius'));
    if (px !== null) radii[size] = px;
  }
  return radii;
}

function takeSizes(find: Finder, asked: number[]): Map<number, number> {
  const sizes = new Map<number, number>();
  for (const n of asked) {
    const px = find.agreed([`fs-${n}`], FS_DEFAULT[n - 1], (css) => length(css, `fs-${n}`, 'font-size'));
    if (px !== null) sizes.set(n, px);
  }
  return sizes;
}

/** What is still to be asked of the live page once these were found. */
function remaining(ask: BootstrapUnread, found: BootstrapTheme, sizes: Map<number, number>): BootstrapUnread {
  const fontSizes = (ask.fontSizes ?? []).filter((n) => !sizes.has(n));
  const radii = (ask.radii ?? []).filter((size) => found.radii?.[size] === undefined);
  const colors = (ask.colors ?? []).filter((name) => found.colors?.[name] === undefined);
  return {
    ...(ask.spacers && !found.spacers && { spacers: true as const }),
    ...(fontSizes.length && { fontSizes }),
    ...(radii.length && { radii }),
    ...(colors.length && { colors }),
  };
}

/** The Sass's reading with what these compiled sheets say of the rest laid under it. */
export function withCompiled(read: BootstrapReading, sheets: Sheet[]): BootstrapReading & { from: FromCompiled } {
  const { ask, theme } = read;
  const find = new Finder(sheets);
  const spacers = ask.spacers ? find.agreed(['p-*'], SPACERS, spacersOf) : null;
  const sizes = takeSizes(find, ask.fontSizes ?? []);
  const radii = takeRadii(find, ask.radii ?? []);
  const more = read.unread.includes('$theme-colors') ? themeColorNames(sheets) : [];
  const names = [...(ask.colors ?? []), ...more].filter((name) => !Object.hasOwn(theme.colors ?? {}, name));
  const colors = takeColors(find, names);
  const found: BootstrapTheme = {
    ...(spacers && { spacers }),
    ...(sizes.size && { fontSizes: (theme.fontSizes ?? FS_DEFAULT).map((n, i) => sizes.get(i + 1) ?? n) }),
    ...(Object.keys(radii).length && { radii: { ...radii, ...theme.radii } }),
    ...(Object.keys(colors).length && { colors: { ...colors, ...theme.colors } }),
  };
  return {
    ...read,
    theme: { ...theme, ...found },
    ask: remaining(ask, found, sizes),
    from: { classes: find.classes, sheets: [...find.sheets] },
  };
}

/** The compiled Bootstrap sheets written since `since`. */
async function bootstrapSheets(root: string, since: number): Promise<Sheet[]> {
  const sheets: Sheet[] = [];
  for await (const { name, css } of compiledSheets(root, since)) {
    if (!css.includes('--bs-')) continue;
    const utilities = goThrough(name, 'compiled', css, (text) => new CompiledUtilities(text), null);
    if (utilities?.isBootstrap()) sheets.push({ name, css: utilities });
  }
  return sheets;
}

/** What the project's Sass sets, with what its reader gave up on taken from the project's compiled CSS where it says. */
export async function filledFromCompiled(
  root: string,
  read: BootstrapReading,
  sassFiles: string[],
): Promise<BootstrapReading & { from: FromCompiled }> {
  const sheets = read.unread.length ? await bootstrapSheets(root, await newest(sassFiles)) : [];
  return withCompiled(read, sheets);
}

/** Every value the canvas names a class for, for a project with no Sass to say which it changed. */
const EVERYTHING: BootstrapUnread = {
  spacers: true,
  fontSizes: FS_DEFAULT.map((_, i) => i + 1),
  radii: Object.keys(RADIUS_CLASSES) as Array<keyof BootstrapRadii>,
  colors: COLOR_NAMES,
};

/**
 * What a customised compiled Bootstrap says where there is no Sass: each value that is not Bootstrap's own, and what it
 * didn't settle, which only the live page can say (a build served from memory, or from a CDN, is not in the project).
 */
export async function readBuild(
  root: string,
): Promise<{ theme: BootstrapTheme; from: FromCompiled; ask: BootstrapUnread }> {
  // `$theme-colors` as unread is what has the build's own theme colours looked for.
  const all: BootstrapReading = { theme: {}, set: [], unread: ['$theme-colors'], ask: EVERYTHING };
  const { theme, from, ask } = withCompiled(all, await bootstrapSheets(root, 0));
  return { theme, from, ask: Object.keys(ask).length ? { whole: true, ...ask } : ask };
}
