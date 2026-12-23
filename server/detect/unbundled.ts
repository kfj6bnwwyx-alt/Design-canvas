import path from 'node:path';
import { readProjectFile } from '../ownFile.ts';
import { firstExisting } from './files.ts';
import { VITE_CONFIGS } from './viteHmr.ts';

const MAX_BYTES = 256 * 1024;

/**
 * Whether the project's pages load each of its modules by itself, from the one page at its root: a plain Vite app. Then
 * a module no page loaded had no part in it. One that also renders on a server (Astro, SvelteKit) has no such page, or
 * says where what it rendered goes, and may show a component the browser never loads.
 */
export async function loadsEachModule(root: string): Promise<boolean> {
  if (!(await firstExisting(root, VITE_CONFIGS))) return false;
  const html = await readProjectFile(path.join(root, 'index.html'), MAX_BYTES).catch(() => '');
  return (
    /<script\b[^>]*\btype=["']?module["']?[^>]*\bsrc=|<script\b[^>]*\bsrc=[^>]*\btype=["']?module/i.test(html) &&
    !/<!--\s*(?:ssr|app-)/i.test(html)
  );
}
