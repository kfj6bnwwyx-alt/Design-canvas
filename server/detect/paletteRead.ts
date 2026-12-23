import path from 'node:path';
import { stripComments } from './themeCss.ts';

/**
 * What a stylesheet says about where a Tailwind 4 theme may come from, kept
 * small so every stylesheet of a project can be looked at and none held.
 */
export interface SheetFacts {
  file: string;
  /** It imports `tailwindcss`: the entry of the project's Tailwind. */
  entry: boolean;
  /** `@plugin` or `@config`: code that can add colours to the theme. */
  code: boolean;
  /** What each `@import` names, or null when one couldn't be read. */
  imports: string[] | null;
  /** The imports that could be read, in order, even when one couldn't. */
  named: string[];
}

const IMPORT = /@import\s+(?:url\(\s*)?(["'])([^"']+)\1/g;

/** Whether every `@import` was read: each is a plain string or `url("…")`. */
const allRead = (css: string, named: string[]) => named.length === (css.match(/@import\b/g)?.length ?? 0);

const isTailwindImport = (target: string) => target === 'tailwindcss' || target.startsWith('tailwindcss/');

/** Another site's stylesheet, which the browser fetches on its own and Tailwind's build never takes in. */
const isRemote = (target: string) => /^(https?:)?\/\//.test(target) || target.startsWith('data:');

export function sheetFacts(file: string, text: string): SheetFacts {
  const css = stripComments(text);
  const named = [...css.matchAll(IMPORT)].map((m) => m[2]);
  const imports = allRead(css, named) ? named : null;
  return {
    file,
    entry: !!imports?.some(isTailwindImport),
    code: /@(plugin|config)\b/.test(css),
    imports,
    named,
  };
}

/** The project sheets a sheet takes in, or null when it loads code, or has an `@import` that can't be followed. */
function takenIn(sheet: SheetFacts, byFile: Map<string, SheetFacts>): SheetFacts[] | null {
  if (sheet.code || !sheet.imports) return null;
  const out: SheetFacts[] = [];
  for (const target of sheet.imports) {
    if (isTailwindImport(target) || isRemote(target)) continue;
    // An alias was resolved to a file's own path (importAliases.ts).
    const taken = target.startsWith('.') || path.isAbsolute(target) ? byFile.get(path.resolve(path.dirname(sheet.file), target)) : undefined;
    if (!taken) return null;
    out.push(taken);
  }
  return out;
}

/**
 * Whether the `@theme` blocks read are the project's whole theme. Starting at
 * the sheets that import Tailwind, and following their `@import`s, no sheet
 * loads a plugin or a config, and every import is Tailwind's own, another
 * site's, or a sheet that was read. A package's theme
 * (`@import "@acme/ui/theme.css"`), a plugin's colours and a sheet the reader
 * didn't reach (one too big, or past the limit on how many it takes) leave it
 * unknown. Not seen: an `@theme` in a `<style>` of a component, or in Sass.
 */
export function isThemeWhole(sheets: SheetFacts[], reachedLimit: boolean): boolean {
  const byFile = new Map(sheets.map((s) => [s.file, s]));
  const queue = sheets.filter((s) => s.entry);
  if (reachedLimit || !queue.length) return false;
  const seen = new Set(queue);
  for (const sheet of queue) {
    const taken = takenIn(sheet, byFile);
    if (!taken) return false;
    for (const next of taken.filter((t) => !seen.has(t))) {
      seen.add(next);
      queue.push(next);
    }
  }
  return true;
}
