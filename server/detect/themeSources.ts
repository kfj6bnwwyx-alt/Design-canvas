// Where else a Tailwind 4 `@theme` may be written: in the `<style>` of a component, and in a sheet too big to read
// whole. Both are read as text and cut down to what matters before anything parses them, within a budget of files,
// bytes and time.

import path from 'node:path';
import { readProjectFile } from '../ownFile.ts';
import { goThrough } from '../readBudget.ts';
import { cssMarks, lastOf, nextOf } from '../textScan.ts';
import { MAX_CSS_BYTES, projectCss } from './projectCss.ts';

export const COMPONENT_FILE = /\.(vue|svelte|astro)$/;
const COMPONENTS = { total: 4 * 1024 * 1024, millis: 10_000 };
/** The biggest sheet looked through for its `@theme` blocks, and how much of such sheets in all. */
const LARGE = { each: 8 * 1024 * 1024, total: 16 * 1024 * 1024 };

/** Where the block that opens at `open` ends, or the text's end. */
function blockEnd(css: string, open: number): number {
  let depth = 0;
  for (const { char, index } of cssMarks(css, open, true)) {
    if (char === '{') depth++;
    else if (char === '}' && --depth === 0) return index + 1;
  }
  return css.length;
}

/** The `@theme` blocks of a sheet, without reading what is between them. */
function themeBlocks(css: string): string[] {
  const blocks: string[] = [];
  const stop = nextOf(css, /[{;]/g);
  const [comment, over] = [lastOf(css, '/*'), lastOf(css, '*/')];
  const head = /@theme\b/g;
  for (let m = head.exec(css); m; m = head.exec(css)) {
    const open = stop(m.index);
    // One written inside a comment is no block.
    if (css[open] !== '{' || comment(m.index) > over(m.index)) continue;
    const end = blockEnd(css, open);
    blocks.push(css.slice(m.index, end));
    head.lastIndex = end;
  }
  return blocks;
}

const MAX_STATEMENT = 500;

/** The `@import`, `@plugin` and `@config` statements of a sheet. */
function statements(css: string): string[] {
  const stop = nextOf(css, /[{;]/g);
  return [...css.matchAll(/@(?:import|plugin|config)\b/g)].flatMap((m) => {
    const end = stop(m.index);
    return css[end] === ';' && end - m.index - m[0].length <= MAX_STATEMENT ? [css.slice(m.index, end + 1)] : [];
  });
}

/** What of a big sheet says anything about the theme: its imports, whether it loads code, and its `@theme` blocks. */
export function themeParts(css: string): string {
  return [...statements(css), ...themeBlocks(css)].join('\n');
}

/** The contents of each `<style>` of a component. */
export function styleBlocks(source: string): string[] {
  const blocks: string[] = [];
  const open = /<style\b/gi;
  const close = /<\/style\s*>/gi;
  for (let m = open.exec(source); m; m = open.exec(source)) {
    const from = source.indexOf('>', open.lastIndex) + 1;
    close.lastIndex = from;
    const end = from ? close.exec(source) : null;
    if (!end) break;
    blocks.push(source.slice(from, end.index));
    open.lastIndex = close.lastIndex;
  }
  return blocks;
}

export interface ThemeText {
  file: string;
  text: string;
}

/** The `@theme` blocks of the project's component styles, and whether every component was looked at. */
export async function componentThemes(root: string): Promise<{ sheets: ThemeText[]; whole: boolean }> {
  const until = Date.now() + COMPONENTS.millis;
  const sheets: ThemeText[] = [];
  let total = 0;
  for (const file of await projectCss(root, COMPONENT_FILE)) {
    const source = await readProjectFile(file, MAX_CSS_BYTES).catch(() => '');
    total += source.length;
    if (total > COMPONENTS.total || Date.now() > until) return { sheets, whole: false };
    if (!source.includes('@theme')) continue;
    const name = path.relative(root, file);
    const text = goThrough(name, 'styles', source, (s) => styleBlocks(s).flatMap(themeBlocks).join('\n'), '');
    if (text) sheets.push({ file, text });
  }
  return { sheets, whole: true };
}

/** The sheets too big to read whole, each cut down to its theme parts. */
export async function largeSheets(root: string): Promise<ThemeText[]> {
  const files = await projectCss(root, undefined, { over: MAX_CSS_BYTES, upTo: LARGE.each });
  const sheets: ThemeText[] = [];
  let total = 0;
  for (const file of files) {
    const css = await readProjectFile(file, LARGE.each).catch(() => null);
    total += css?.length ?? 0;
    if (css === null || total > LARGE.total) break;
    const text = goThrough(path.relative(root, file), 'theme', css, themeParts, null);
    // One that isn't read may hold anything, so the theme isn't known whole.
    sheets.push({ file, text: text ?? '@plugin;' });
  }
  return sheets;
}
