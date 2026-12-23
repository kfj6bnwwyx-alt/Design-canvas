import path from 'node:path';
import { readProjectFile } from '../ownFile.ts';
import { firstExisting } from './files.ts';
import { exportedObjectAt, type Lit, readLiteralAt } from './jsLiteral.ts';

// Where a project's Vite listens for its hot updates, read from its config as text and never run: `base`, joined with
// `server.ws.path` or, by its older name, `server.hmr.path`, as Vite itself joins them. Safe mode lets that one address
// through (safe.ts).

/** In the order Vite looks for them. */
export const VITE_CONFIGS = ['js', 'mjs', 'ts', 'cjs', 'mts', 'cts'].map((ext) => `vite.config.${ext}`);
const MAX_CONFIG_BYTES = 256 * 1024;

type Obj = { [key: string]: Lit };
const isTable = (v: Lit | undefined): v is Obj => typeof v === 'object' && v !== null && !Array.isArray(v);
const table = (v: Lit | undefined): Obj => (isTable(v) ? v : {});

/** `defineConfig(({ mode }) => ({ … }))`: where the object a function hands straight back begins. */
export function returnedObjectAt(src: string): number | null {
  const m = /export\s+default\s+(?:[\w$.]+\s*\(\s*)?(?:async\s*)?\([^()]*\)\s*=>\s*\(\s*(?=\{)/.exec(src);
  return m && m.index + m[0].length;
}

/** `base` as the dev server uses it: a path that ends in `/`. Null when it's written as something we can't read. */
function devBase(base: Lit | undefined): string | null {
  if (base === undefined) return '/';
  if (typeof base !== 'string') return null;
  if (base === '' || base.startsWith('.')) return '/';
  try {
    const { pathname } = new URL(base, 'http://vite.invalid');
    return pathname.endsWith('/') ? pathname : `${pathname}/`;
  } catch {
    return null;
  }
}

/** The path of the socket for hot updates that a Vite config's text gives, or null when it can't be told. */
export function hmrPathIn(src: string): string | null {
  const at = exportedObjectAt(src) ?? returnedObjectAt(src);
  if (at === null) return null;
  const config = table(readLiteralAt(src, at));
  const server = table(config.server);
  const own = table(server.ws).path ?? table(server.hmr).path;
  const base = devBase(config.base);
  if (base === null || (own !== undefined && typeof own !== 'string')) return null;
  return path.posix.join(base, own ?? '');
}

/** The same for a project, from its config file as it is now; null with no config, or one that can't be read. */
export async function viteHmrPath(root: string): Promise<string | null> {
  const name = await firstExisting(root, VITE_CONFIGS);
  if (!name) return null;
  return readProjectFile(path.join(root, name), MAX_CONFIG_BYTES).then(hmrPathIn, () => null);
}
