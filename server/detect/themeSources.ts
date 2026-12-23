// Where else a Tailwind 4 `@theme` may be written: in the `<style>` of a component, and in a sheet too big to read
// whole. Both are read as text and cut down to what matters before anything parses them, within a budget of files,
// bytes and time.

import { readProjectFile } from '../ownFile.ts';
import { MAX_CSS_BYTES, projectCss } from './projectCss.ts';

export const COMPONENT_FILE = /\.(vue|svelte|astro)$/;
const COMPONENTS = { total: 4 * 1024 * 1024, millis: 1000 };
/** The biggest sheet looked through for its `@theme` blocks, and how much of such sheets in all. */
const LARGE = { each: 8 * 1024 * 1024, total: 16 * 1024 * 1024 };

/** Comments and strings, which may hold braces, and the braces. */
const MARKS = /\/\*[\s\S]*?(?:\*\/|$)|"(?:[^"\\\n]|\\.)*"|'(?:[^'\\\n]|\\.)*'|[{}]/g;

/** Where the block that opens at `open` ends, or the text's end. */
function blockEnd(css: string, open: number): number {
  const marks = new RegExp(MARKS);
  marks.lastIndex = open;
  let depth = 0;
  for (let m = marks.exec(css); m; m = marks.exec(css)) {
    if (m[0] === '{') depth++;
    else if (m[0] === '}' && --depth === 0) return m.index + 1;
  }
  return css.length;
}

/** The `@theme` blocks of a sheet, without reading what is between them. */
function themeBlocks(css: string): string[] {
  const blocks: string[] = [];
  const head = /@theme\b[^{;]*\{/g;
  for (let m = head.exec(css); m; m = head.exec(css)) {
    // One written inside a comment is no block.
    if (css.lastIndexOf('/*', m.index) > css.lastIndexOf('*/', m.index)) continue;
    const end = blockEnd(css, m.index + m[0].length - 1);
    blocks.push(css.slice(m.index, end));
    head.lastIndex = end;
  }
  return blocks;
}

/** What of a big sheet says anything about the theme: its imports, whether it loads code, and its `@theme` blocks. */
export function themeParts(css: string): string {
  const statements = css.match(/@(?:import|plugin|config)\b[^;{]{0,500};/g) ?? [];
  return [...statements, ...themeBlocks(css)].join('\n');
}

/** The contents of each `<style>` of a component. */
export function styleBlocks(source: string): string[] {
  const blocks: string[] = [];
  const open = /<style\b[^>]*>/gi;
  const close = /<\/style\s*>/gi;
  for (let m = open.exec(source); m; m = open.exec(source)) {
    close.lastIndex = open.lastIndex;
    const end = close.exec(source);
    if (!end) break;
    blocks.push(source.slice(open.lastIndex, end.index));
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
    const text = styleBlocks(source).flatMap(themeBlocks).join('\n');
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
    sheets.push({ file, text: themeParts(css) });
  }
  return sheets;
}
