import path from 'node:path';
import type { TailwindTheme } from '../../src/shared/project.ts';
import { readOwnFile, readProjectFile } from '../ownFile.ts';
import { bounded, goThrough, letOthersIn, noteUnread, spend } from '../readBudget.ts';
import { firstExisting, readJson } from './files.ts';
import { type Aliases, importAliases } from './importAliases.ts';
import { isThemeWhole, type SheetFacts, sheetFacts } from './paletteRead.ts';
import { MAX_CSS_FILES, projectCss } from './projectCss.ts';
import { MAX_CONFIG_BYTES, parseTailwindConfig } from './tailwindConfig.ts';
import { declareInto, themeDeclarations } from './themeCss.ts';
import { type Step, themeOrders } from './themeOrder.ts';
import { componentThemes, largeSheets } from './themeSources.ts';

const TAILWIND_PACKAGES = ['tailwindcss', '@tailwindcss/vite', '@tailwindcss/postcss', '@tailwindcss/cli'];
const TAILWIND_CONFIGS = ['tailwind.config.js', 'tailwind.config.cjs', 'tailwind.config.mjs', 'tailwind.config.ts'];

/** Tailwind's version and theme, with a note of where they came from; null when the project doesn't use it. */
export async function detectTailwind(
  root: string,
  deps: Record<string, unknown>,
): Promise<{ tailwind: TailwindTheme; note: string } | null> {
  const config = await firstExisting(root, TAILWIND_CONFIGS);
  if (!TAILWIND_PACKAGES.some((name) => name in deps) && !config) return null;
  const version = await tailwindVersion(root, deps, config);
  if (version !== 4) {
    const theme = config ? await readV3Theme(root, config) : {};
    const note = !config
      ? 'Tailwind 3 with the default theme.'
      : Object.keys(theme).some((key) => key !== 'paletteRead')
        ? `Tailwind 3; theme from ${config} (values written out in the file; anything computed isn't read).`
        : `Tailwind 3 with the default theme: no values written out in ${config} to read.`;
    return { tailwind: { version, ...theme }, note };
  }
  const { theme, files } = await readV4Theme(root);
  return {
    tailwind: { version, ...theme },
    note: files.length
      ? `Tailwind 4; theme from ${files.map((f) => path.relative(root, f)).join(', ')}.`
      : 'Tailwind 4 with the default theme (no @theme block found).',
  };
}

/** The installed version if node_modules has it, else the major in the declared range, else v3 for a JS config. */
async function tailwindVersion(root: string, deps: Record<string, unknown>, config: string | null): Promise<3 | 4> {
  const installed = await readJson(path.join(root, 'node_modules/tailwindcss/package.json'));
  const fromInstalled = majorOf(installed?.version);
  if (fromInstalled) return fromInstalled >= 4 ? 4 : 3;
  for (const name of TAILWIND_PACKAGES) {
    const major = majorOf(deps[name]);
    if (major) return major >= 4 ? 4 : 3;
  }
  // `@tailwindcss/*` packages only exist from v4; a JS config is the v3 way.
  if (TAILWIND_PACKAGES.slice(1).some((n) => n in deps)) return 4;
  return config ? 3 : 4;
}

function majorOf(range: unknown): number | null {
  const m = typeof range === 'string' ? /(\d+)/.exec(range) : null;
  return m ? Number(m[1]) : null;
}

/** v4 themes live in CSS: find `@theme` blocks and read the values the canvas snaps to. */
async function readV4Theme(root: string): Promise<{ theme: Omit<TailwindTheme, 'version'>; files: string[] }> {
  const files = await projectCss(root);
  const themes: Declared = new Map();
  const facts: SheetFacts[] = [];
  const take = (file: string, text: string | null) => {
    // A sheet that can't be read may hold anything.
    const read =
      text === null ? null : goThrough(path.relative(root, file), 'sheet', text, (t) => sheetOf(file, t), null);
    facts.push(read?.facts ?? { file, entry: false, code: true, imports: null, named: [] });
    if (read?.says) themes.set(file, read.says);
  };
  for (const file of files) {
    take(file, await readProjectFile(file).catch(() => null));
    await letOthersIn();
  }
  for (const { file, text } of await largeSheets(root)) {
    take(file, text);
    await letOthersIn();
  }
  const aliases = await importAliases(root);
  const components = await componentThemes(root);
  // A component's theme is its own build's: its names are offered, and it takes none away.
  const apart: string[] = [];
  for (const { file, text } of components.sheets) {
    const says = goThrough(path.relative(root, file), 'component', text, themeIn, null);
    if (!says) continue;
    themes.set(file, says);
    apart.push(file);
  }
  const theme = togetherTheme(facts, themes, apart, aliases);
  if (!theme) return { theme: {}, files: [] };
  if (components.whole && isThemeWhole(facts, files.length >= MAX_CSS_FILES)) theme.paletteRead = true;
  return { theme, files: [...themes.keys()] };
}

/** What each sheet with a theme declares in it: read once, however many builds take the sheet in. */
type Declared = Map<string, [string, string][]>;

/** What a sheet's `@theme` blocks declare; null when it is nothing the canvas takes from a theme. */
function themeIn(text: string): [string, string][] | null {
  const says = themeDeclarations(text);
  const theme: Theme = {};
  declareInto(theme, says);
  return Object.keys(theme).length > 0 ? says : null;
}

const sheetOf = (file: string, text: string) => ({ facts: sheetFacts(file, text), says: themeIn(text) });

/** Room for a project of many builds that each take the same theme in. */
const TOGETHER = 100_000;

/** The sheets' themes joined; null when there is too much in how they import each other to go through. */
function togetherTheme(facts: SheetFacts[], themes: Declared, apart: string[], aliases: Aliases): Theme | null {
  const made = bounded(TOGETHER, () => {
    resolveAliases(facts, aliases);
    return joinedTheme(facts, themes, apart);
  });
  if (made.read) return made.value;
  noteUnread('how the stylesheets import each other');
  return null;
}

/** An aliased import of a sheet that was read becomes that sheet's own path, so it takes its place in the order. */
function resolveAliases(facts: SheetFacts[], aliases: Aliases): void {
  const read = new Set(facts.map((f) => f.file));
  const own = (target: string) =>
    target.startsWith('.') ? target : (aliases(target).find((f) => read.has(f)) ?? target);
  for (const fact of facts) {
    fact.named = fact.named.map(own);
    fact.imports &&= fact.named;
  }
}

/** One build's theme: its sheets read over each other in order, with Tailwind's own names back where it is imported. */
function themeOf(steps: Step[], themes: Declared): Theme {
  const theme: Theme = {};
  for (const step of steps) {
    // Tailwind's own theme brings back its names and its spacing unit.
    if (step === null) {
      delete theme.removed;
      delete theme.noSpacing;
    } else declareInto(theme, themes.get(step) ?? []);
  }
  return theme;
}

/**
 * The project's theme from the sheets that have one. A name is taken away in the build that resets it, and Tailwind's
 * own only where every build does. A sheet no build is seen to take in, and a component's style, give their names and takes nothing away.
 */
function joinedTheme(facts: SheetFacts[], declared: Declared, apart: string[]): Theme {
  const { builds, loose } = themeOrders(facts);
  const themes = builds.map((steps) => themeOf(steps, declared));
  const theme: Theme = {};
  for (const file of [...loose, ...apart]) mergeTheme(theme, themeOf([file], declared));
  for (const built of themes) mergeTheme(theme, built);
  const removed = themes[0]?.removed?.filter((name) =>
    themes.every((t) => {
      spend((t.removed?.length ?? 0) >> 3);
      return t.removed?.includes(name);
    }),
  );
  if (removed?.length) theme.removed = removed;
  // A unit one build sets is one the project has.
  if (themes.length && themes.every((t) => t.noSpacing)) theme.noSpacing = true;
  return theme;
}

/** A v3 theme lives in a JS config, which is read as text and never run. */
async function readV3Theme(root: string, config: string): Promise<Omit<TailwindTheme, 'version'>> {
  const text = await readOwnFile(root, path.join(root, config), MAX_CONFIG_BYTES).catch(() => null);
  return text ? goThrough(config, 'config', text, parseTailwindConfig, {}) : {};
}

type Theme = Omit<TailwindTheme, 'version'>;

/** How many names a theme holds. */
const sizeOf = (theme: Theme): number =>
  Object.values(theme).reduce((sum: number, part) => sum + Object.keys(Object(part)).length, 0);

/** A later theme's values over an earlier one's: names by name, lists joined. What it takes away is `joinedTheme`'s to say. */
function mergeTheme(into: Theme, from: Theme): void {
  spend(sizeOf(into) + sizeOf(from));
  if (from.spacing !== undefined) into.spacing = from.spacing;
  if (from.colors) into.colors = [...new Set([...(into.colors ?? []), ...from.colors])];
  if (from.spacingTokens) into.spacingTokens = [...new Set([...(into.spacingTokens ?? []), ...from.spacingTokens])];
  if (from.leadings) into.leadings = [...new Set([...(into.leadings ?? []), ...from.leadings])];
  for (const key of ['text', 'radius', 'breakpoints', 'spacingNames'] as const) {
    if (from[key]) into[key] = { ...into[key], ...from[key] };
  }
  if (from.shadows) into.shadows = { ...into.shadows, ...from.shadows };
}
