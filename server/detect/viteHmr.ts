import path from 'node:path';
import { findDevCommand } from '../devServer.ts';
import { readProjectFile } from '../ownFile.ts';
import { goThrough } from '../readBudget.ts';
import { firstExisting } from './files.ts';
import { exportedObjectAt, type Lit, readLiteralAt, SKIPPED } from './jsLiteral.ts';
import { cliBaseIn } from './viteCliBase.ts';

// Where a project's Vite listens for its hot updates, read from its config as text and never run: `base`, joined with
// `server.ws.path` or, by its older name, `server.hmr.path`, as Vite itself joins them. The base may be given by the dev
// script instead (`--base`), or by SvelteKit, whose `kit.paths.base` replaces both. Astro is different: it doesn't give
// Vite its own `base`, and reads no Vite config but the `vite` of its own. Safe mode lets that one address through (safe.ts).

/** In the order Vite looks for them. */
export const VITE_CONFIGS = ['js', 'mjs', 'ts', 'cjs', 'mts', 'cts'].map((ext) => `vite.config.${ext}`);
const ASTRO_CONFIGS = ['mjs', 'js', 'ts', 'mts'].map((ext) => `astro.config.${ext}`);
const SVELTE_CONFIGS = ['js', 'ts', 'mjs', 'mts'].map((ext) => `svelte.config.${ext}`);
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
export function devBase(base: Lit | undefined): string | null {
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

/** The object a config's text exports, or null when there is none to be read. */
function configIn(src: string): Obj | null {
  const at = exportedObjectAt(src) ?? returnedObjectAt(src);
  return at === null ? null : table(readLiteralAt(src, at));
}

/** The socket's path for a Vite config, with `base` in place of its own when it's given. */
function pathOf(config: Obj, base: Lit | undefined = config.base): string | null {
  const server = table(config.server);
  const own = table(server.ws).path ?? table(server.hmr).path;
  const root = devBase(base);
  if (root === null || (own !== undefined && typeof own !== 'string')) return null;
  return path.posix.join(root, own ?? '');
}

/** The path of the socket for hot updates that a Vite config's text gives, or null when it can't be told. */
export function hmrPathIn(src: string, base?: Lit): string | null {
  const config = configIn(src);
  return config && pathOf(config, base);
}

/** The same for an Astro config's text: only what its `vite` says counts. */
export function astroHmrPathIn(src: string): string | null {
  const config = configIn(src);
  if (!config || (config.vite !== undefined && !isTable(config.vite))) return null;
  return pathOf(table(config.vite));
}

/** The base SvelteKit gives Vite, from its config's text: undefined when it isn't SvelteKit's, `SKIPPED` if worked out. */
export function svelteKitBase(src: string): Lit | undefined {
  const kit = configIn(src)?.kit;
  if (kit === undefined || kit === SKIPPED) return kit;
  const { paths } = table(kit);
  return paths === SKIPPED ? SKIPPED : (table(paths).base ?? '');
}

/** The text of the first of these files the project has, or null. */
async function textOf(root: string, names: string[]): Promise<string | null> {
  const name = await firstExisting(root, names);
  return name && readProjectFile(path.join(root, name), MAX_CONFIG_BYTES).catch(() => null);
}

/** The base set outside the Vite config, which wins over it: undefined when none is, `SKIPPED` when it can't be told. */
async function baseOutside(root: string): Promise<Lit | undefined> {
  const svelte = await textOf(root, SVELTE_CONFIGS);
  const kit = svelte === null ? undefined : goThrough('svelte.config', 'base', svelte, svelteKitBase, SKIPPED);
  if (kit !== undefined) return kit;
  const script = (await findDevCommand(root))?.text;
  const given = script === undefined ? undefined : cliBaseIn(script);
  return given === null ? SKIPPED : given;
}

/** The same for a project, from its config files as they are now; null with none, or when it can't be told. */
export async function viteHmrPath(root: string): Promise<string | null> {
  const astro = await textOf(root, ASTRO_CONFIGS);
  if (astro !== null) return goThrough('astro.config', 'socket', astro, astroHmrPathIn, null);
  const [vite, base] = await Promise.all([textOf(root, VITE_CONFIGS), baseOutside(root)]);
  if (vite !== null) return goThrough('vite.config', 'socket', vite, (src) => hmrPathIn(src, base), null);
  return base === undefined || (await firstExisting(root, VITE_CONFIGS)) ? null : pathOf({}, base);
}
