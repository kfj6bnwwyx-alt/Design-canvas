import path from 'node:path';
import { readProjectFile } from '../ownFile.ts';
import { goThrough } from '../readBudget.ts';
import { lastOf, nextOf } from '../textScan.ts';
import { firstExisting } from './files.ts';
import { projectCss } from './projectCss.ts';

const TAILWIND_CONFIGS = ['tailwind.config.js', 'tailwind.config.cjs', 'tailwind.config.mjs', 'tailwind.config.ts'];
const PAGES = ['index.html', 'index.htm'];
/** Where a bundled app keeps its page: Vite's at the root, Angular's in `src`, others' in `public`. */
const APP_PAGES = ['index.html', 'src/index.html', 'public/index.html'];

/** What a folder with no package.json says about its CSS framework, from its own files. */
export interface LooseFinding {
  /** Stand-in dependencies for the detectors that read package.json. */
  deps: Record<string, string>;
  note: string;
}

/** Tailwind 4 imports its package or has an `@theme` block; Tailwind 3 has `@tailwind` directives. */
export function tailwindVersionInCss(css: string): 3 | 4 | null {
  if (/@import\s+(?:url\(\s*)?["']tailwindcss["'/]/.test(css) || /@theme\b/.test(css)) return 4;
  if (/@tailwind\s+(base|components|utilities)\b/.test(css)) return 3;
  return null;
}

/** Whether markup links Bootstrap's stylesheet. */
export function linksBootstrap(html: string): boolean {
  const text = html.toLowerCase();
  const [link, closed] = [lastOf(text, '<link'), lastOf(text, '>')];
  const quote = nextOf(text, /["']/g);
  return [...text.matchAll(/\bhref=["']/g)].some((m) => {
    // In the tag of a `<link`: none ended since the last one began.
    if (link(m.index) <= closed(m.index)) return false;
    const from = m.index + m[0].length;
    const address = text.slice(from, quote(from));
    const named = address.indexOf('bootstrap');
    return named >= 0 && address.includes('.css', named);
  });
}

/** Whether one of an app's own index pages links Bootstrap's stylesheet, as a CDN `<link>` does with no package of it. */
export async function pageLinksBootstrap(root: string): Promise<boolean> {
  const found = await Promise.all(APP_PAGES.map((p) => ask(root, path.join(root, p), linksBootstrap)));
  return found.includes(true);
}

/** What one of the folder's files says when asked something; null for one that can't be read. */
async function ask<T>(dir: string, file: string, read: (text: string) => T): Promise<T | null> {
  const text = await readProjectFile(file).catch(() => '');
  return goThrough(path.relative(dir, file), read.name, text, read, null);
}

/** What an index page links, or a stylesheet that holds a page's markup. */
async function bootstrapLinked(dir: string, sheets: string[]): Promise<boolean> {
  const page = await firstExisting(dir, PAGES);
  const files = [...(page ? [path.join(dir, page)] : []), ...sheets];
  for (const file of files) if (await ask(dir, file, linksBootstrap)) return true;
  return false;
}

async function tailwindIn(dir: string, sheets: string[]): Promise<3 | 4 | null> {
  const versions = await Promise.all(sheets.map((file) => ask(dir, file, tailwindVersionInCss)));
  return versions.includes(4) ? 4 : versions.includes(3) ? 3 : null;
}

/** Tailwind or Bootstrap read off a folder's config file, stylesheets and index page; null when none shows. */
export async function detectLoose(dir: string): Promise<LooseFinding | null> {
  const config = await firstExisting(dir, TAILWIND_CONFIGS);
  const sheets = await projectCss(dir);
  const version = (await tailwindIn(dir, sheets)) ?? (config ? 3 : null);
  if (version) {
    return {
      deps: { tailwindcss: version === 4 ? '^4' : '^3' },
      note: "No package.json: Tailwind read from the folder's own files.",
    };
  }
  if (await bootstrapLinked(dir, sheets)) {
    return { deps: { bootstrap: '*' }, note: 'No package.json: Bootstrap found linked in the index page.' };
  }
  return null;
}
