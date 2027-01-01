// The files an aliased `@import "@/styles/theme.css"` may name, from what a project declares in plain text:
// `compilerOptions.paths` of `tsconfig.json` or `jsconfig.json` (and the configs they extend by a relative path or
// only reference, as Vite's templates do), and a `resolve.alias` written out as strings in the Vite config. Nothing is run.

import path from 'node:path';
import { isObject, str } from '../../src/shared/guards.ts';
import { readOwnFile } from '../ownFile.ts';
import { goThrough, spend } from '../readBudget.ts';
import { firstExisting } from './files.ts';
import { exportedObjectAt, type Lit, readLiteralAt } from './jsLiteral.ts';
import { returnedObjectAt, VITE_CONFIGS } from './viteHmr.ts';

const MAX_BYTES = 256 * 1024;
const MAX_EXTENDS = 3;
/** The most configs one look reads by following `references`. */
const MAX_CONFIGS = 12;

/** The files a specifier may name, best first. */
export type Aliases = (target: string) => string[];

interface Rule {
  /** `@/*` as written, or an exact name. */
  pattern: string;
  to: string[];
}

const record = (v: unknown): Record<string, unknown> => (isObject(v) ? v : {});

async function readText(root: string, file: string): Promise<string | null> {
  return readOwnFile(root, file, MAX_BYTES).catch(() => null);
}

/** A JSON file with comments and trailing commas, read as the object literal it is. */
async function readJsonc(root: string, file: string): Promise<Record<string, unknown>> {
  const text = await readText(root, file);
  const at = text?.indexOf('{') ?? -1;
  if (!text || at < 0) return {};
  return goThrough(path.relative(root, file), 'json', text, (t) => record(readLiteralAt(t, at)), {});
}

/** `paths` of the config, or of one it extends, resolved from where each says to. */
async function pathRules(root: string, file: string, depth = 0): Promise<Rule[]> {
  const config = await readJsonc(root, file);
  const options = record(config.compilerOptions);
  const dir = path.dirname(file);
  if (isObject(options.paths)) {
    const base = path.resolve(dir, str(options.baseUrl) ? options.baseUrl : '.');
    return Object.entries(options.paths).map(([pattern, to]) => ({
      pattern,
      to: (Array.isArray(to) ? to : []).flatMap((t) => (typeof t === 'string' ? [path.resolve(base, t)] : [])),
    }));
  }
  const parent = config.extends;
  if (!str(parent) || !parent.startsWith('.') || depth >= MAX_EXTENDS) return [];
  return pathRules(root, path.resolve(dir, parent.endsWith('.json') ? parent : `${parent}.json`), depth + 1);
}

/** The file a `references` entry names: the file itself, or `tsconfig.json` in the folder. */
const referenced = (from: string, to: string): string => {
  const at = path.resolve(path.dirname(from), to);
  return at.endsWith('.json') ? at : path.join(at, 'tsconfig.json');
};

/** Only those inside the project: a referenced package elsewhere maps names for its own sources. */
async function referencesOf(root: string, file: string): Promise<string[]> {
  const { references } = await readJsonc(root, file);
  return (Array.isArray(references) ? references : []).flatMap((r) => {
    const to = record(r).path;
    const at = str(to) ? referenced(file, to) : '';
    return at.startsWith(root + path.sep) ? [at] : [];
  });
}

/** The configs, then those they reference, then theirs: each once, at most `MAX_CONFIGS`. */
async function withReferenced(root: string, start: string[]): Promise<string[]> {
  const found = [...start];
  for (let i = 0; i < found.length && found.length < MAX_CONFIGS; i++) {
    for (const next of await referencesOf(root, found[i])) {
      if (found.length < MAX_CONFIGS && !found.includes(next)) found.push(next);
    }
  }
  return found;
}

/** `{ '@': '/src' }` or `[{ find: '@', replacement: '/src' }]`, strings only. */
function aliasEntries(alias: unknown): [string, string][] {
  const pairs = Array.isArray(alias)
    ? alias.map((a) => [record(a).find, record(a).replacement])
    : Object.entries(record(alias));
  return pairs.filter((p): p is [string, string] => typeof p[0] === 'string' && typeof p[1] === 'string');
}

/** A path from the project's root, as Vite takes a leading `/`; one relative to whoever imports it is left alone. */
const fromRoot = (root: string, to: string): string | null => {
  if (to.startsWith(root + path.sep)) return to;
  return to.startsWith('/') ? path.join(root, to) : null;
};

/** What a Vite config writes out as its `resolve.alias`. */
function aliasIn(src: string): unknown {
  const at = exportedObjectAt(src) ?? returnedObjectAt(src);
  return at === null ? null : record(record(readLiteralAt(src, at) as Lit).resolve).alias;
}

async function viteRules(root: string): Promise<Rule[]> {
  const name = await firstExisting(root, VITE_CONFIGS);
  const src = name ? await readText(root, path.join(root, name)) : null;
  if (!name || src === null) return [];
  return aliasEntries(goThrough(name, 'alias', src, aliasIn, null)).flatMap(([find, replacement]) => {
    const to = fromRoot(root, replacement);
    if (!to) return [];
    return [
      { pattern: find, to: [to] },
      { pattern: `${find.replace(/\/$/, '')}/*`, to: [`${to.replace(/\/$/, '')}/*`] },
    ];
  });
}

/** What of the target stands where the pattern has its `*`; null when it doesn't match. */
function matched(pattern: string, target: string): string | null {
  const star = pattern.indexOf('*');
  if (star < 0) return pattern === target ? '' : null;
  const [head, tail] = [pattern.slice(0, star), pattern.slice(star + 1)];
  const fits = target.length >= head.length + tail.length && target.startsWith(head) && target.endsWith(tail);
  return fits ? target.slice(head.length, target.length - tail.length) : null;
}

/** The rule with the longest fixed start wins, as TypeScript picks. */
export function resolver(rules: Rule[]): Aliases {
  const sorted = [...rules].sort((a, b) => b.pattern.split('*')[0].length - a.pattern.split('*')[0].length);
  return (target) => {
    spend(sorted.length);
    return sorted.flatMap(({ pattern, to }) => {
      const part = matched(pattern, target);
      return part === null ? [] : to.map((t) => t.replace('*', () => part));
    });
  };
}

async function declaredPaths(root: string): Promise<Rule[]> {
  const own = ['tsconfig.json', 'jsconfig.json'].map((name) => path.join(root, name));
  const configs = await withReferenced(root, own);
  return (await Promise.all(configs.map((file) => pathRules(root, file)))).flat();
}

export async function importAliases(root: string): Promise<Aliases> {
  return resolver([...(await declaredPaths(root)), ...(await viteRules(root))]);
}

/** Every file or pattern (`…/*`) the project's `paths` lead to. */
export async function aliasTargets(root: string): Promise<string[]> {
  return (await declaredPaths(root)).flatMap((rule) => rule.to);
}
