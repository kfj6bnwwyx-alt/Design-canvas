import path from 'node:path';
import { readProjectFile } from '../ownFile.ts';
import { goThrough } from '../readBudget.ts';
import { firstExisting } from './files.ts';
import { VITE_CONFIGS } from './viteHmr.ts';

const MAX_BYTES = 256 * 1024;

/** Whether a page has a script tag that names a module's file. A tag that doesn't end holds the rest of the text. */
export const loadsModule = (html: string): boolean =>
  (html.match(/<script\b[^>]*/gi) ?? []).some((tag) => /\btype=["']?module/i.test(tag) && /\bsrc=/i.test(tag));

/**
 * Whether the project's pages load each of its modules by itself, from the one page at its root: a plain Vite app. Then
 * a module no page loaded had no part in it. One that also renders on a server (Astro, SvelteKit) has no such page, or
 * says where what it rendered goes, and may show a component the browser never loads.
 */
export async function loadsEachModule(root: string): Promise<boolean> {
  if (!(await firstExisting(root, VITE_CONFIGS))) return false;
  const html = await readProjectFile(path.join(root, 'index.html'), MAX_BYTES).catch(() => '');
  const each = (text: string) => loadsModule(text) && !/<!--\s*(?:ssr|app-)/i.test(text);
  return goThrough('index.html', 'modules', html, each, false);
}
