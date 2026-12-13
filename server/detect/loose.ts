import path from 'node:path';
import { readProjectFile } from '../ownFile.ts';
import { firstExisting } from './files.ts';
import { projectCss } from './projectCss.ts';

const TAILWIND_CONFIGS = ['tailwind.config.js', 'tailwind.config.cjs', 'tailwind.config.mjs', 'tailwind.config.ts'];
const PAGES = ['index.html', 'index.htm'];

/** What a folder with no package.json says about its CSS framework, from its own files. */
export interface LooseFinding {
  /** Stand-in dependencies for the detectors that read package.json. */
  deps: Record<string, string>;
  note: string;
}

/** Tailwind 4 imports its package or has an `@theme` block; Tailwind 3 has `@tailwind` directives. */
export function tailwindVersionInCss(css: string): 3 | 4 | null {
  if (/@import\s+(url\()?\s*["']tailwindcss(["'/])/.test(css) || /@theme\b/.test(css)) return 4;
  if (/@tailwind\s+(base|components|utilities)\b/.test(css)) return 3;
  return null;
}

/** Whether markup links Bootstrap's stylesheet. */
export const linksBootstrap = (html: string): boolean =>
  /<link\b[^>]*\bhref=["'][^"']*bootstrap[^"']*\.css/i.test(html);

async function readAll(files: string[]): Promise<string> {
  const texts = await Promise.all(files.map((f) => readProjectFile(f).catch(() => '')));
  return texts.join('\n');
}

async function pageText(dir: string): Promise<string> {
  const name = await firstExisting(dir, PAGES);
  return name ? readAll([path.join(dir, name)]) : '';
}

/** Tailwind or Bootstrap read off a folder's config file, stylesheets and index page; null when none shows. */
export async function detectLoose(dir: string): Promise<LooseFinding | null> {
  const config = await firstExisting(dir, TAILWIND_CONFIGS);
  const css = await readAll(await projectCss(dir));
  const version = tailwindVersionInCss(css) ?? (config ? 3 : null);
  if (version) {
    return {
      deps: { tailwindcss: version === 4 ? '^4' : '^3' },
      note: "No package.json: Tailwind read from the folder's own files.",
    };
  }
  if (linksBootstrap(await pageText(dir)) || linksBootstrap(css)) {
    return { deps: { bootstrap: '*' }, note: 'No package.json: Bootstrap found linked in the index page.' };
  }
  return null;
}
