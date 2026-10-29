import fs from 'node:fs/promises';
import path from 'node:path';
import type { CssFramework, Framework } from '../src/shared/edit.ts';
import type { ProjectInfo, TailwindTheme } from '../src/shared/project.ts';

/**
 * Read the target project's framework and CSS framework from its files
 * (SPEC.md section 3). Never runs project code: package.json, config file
 * names and CSS `@theme` blocks are read as text.
 */
export async function detectProject(dir: string): Promise<ProjectInfo> {
  const root = await findRoot(dir);
  if (!root) return { root: null, framework: 'unknown', css: 'none', notes: [`No package.json found from ${dir}.`] };

  const pkg = await readJson(path.join(root, 'package.json'));
  const deps = { ...asRecord(pkg?.dependencies), ...asRecord(pkg?.devDependencies) };
  const has = (name: string) => name in deps;
  const notes: string[] = [];

  const framework = frameworkOf(has);
  notes.push(framework === 'html' ? 'No UI framework in package.json.' : `${label(framework)} from package.json.`);

  const tailwindConfig = await firstExisting(root, TAILWIND_CONFIGS);
  const tailwindDep = TAILWIND_PACKAGES.find(has);
  let css: CssFramework = 'none';
  let tailwind: TailwindTheme | undefined;
  if (tailwindDep || tailwindConfig) {
    css = 'tailwind';
    const version = await tailwindVersion(root, deps, tailwindConfig);
    tailwind = { version };
    if (version === 4) {
      const theme = await readV4Theme(root);
      Object.assign(tailwind, theme.theme);
      notes.push(
        theme.files.length
          ? `Tailwind 4; theme from ${theme.files.map((f) => path.relative(root, f)).join(', ')}.`
          : 'Tailwind 4 with the default theme (no @theme block found).',
      );
    } else {
      notes.push(
        `Tailwind 3 with the default theme${tailwindConfig ? `: custom values in ${tailwindConfig} aren't read yet` : ''}.`,
      );
    }
  } else if (BOOTSTRAP_PACKAGES.some(has)) {
    css = 'bootstrap';
    notes.push('Bootstrap from package.json, with its default spacing and type scale.');
  } else {
    notes.push('No CSS framework detected; edits use plain CSS values.');
  }

  return { root, framework, css, ...(tailwind && { tailwind }), notes };
}

const TAILWIND_PACKAGES = ['tailwindcss', '@tailwindcss/vite', '@tailwindcss/postcss', '@tailwindcss/cli'];
const TAILWIND_CONFIGS = ['tailwind.config.js', 'tailwind.config.cjs', 'tailwind.config.mjs', 'tailwind.config.ts'];
const BOOTSTRAP_PACKAGES = ['bootstrap', 'react-bootstrap', 'bootstrap-vue', 'bootstrap-vue-next', 'ngx-bootstrap'];

function frameworkOf(has: (name: string) => boolean): Framework {
  if (has('@angular/core')) return 'angular';
  if (has('svelte') || has('@sveltejs/kit')) return 'svelte';
  if (has('vue') || has('nuxt')) return 'vue';
  if (has('react') || has('next') || has('preact')) return 'react';
  return 'html';
}

const LABELS: Record<Framework, string> = {
  react: 'React',
  vue: 'Vue',
  angular: 'Angular',
  svelte: 'Svelte',
  html: 'Plain HTML',
  unknown: 'Unknown',
};
const label = (f: Framework) => LABELS[f];

/** The folder with the nearest package.json, from `dir` up a few levels. */
async function findRoot(dir: string): Promise<string | null> {
  let at = path.resolve(dir);
  for (let i = 0; i < 6; i++) {
    if (await isFile(path.join(at, 'package.json'))) return at;
    const up = path.dirname(at);
    if (up === at) break;
    at = up;
  }
  return null;
}

/** The installed version if node_modules has it, else the major in the declared range, else v3 for a JS config. */
async function tailwindVersion(root: string, deps: Record<string, unknown>, config: string | null): Promise<3 | 4> {
  const installed = await readJson(path.join(root, 'node_modules/tailwindcss/package.json'));
  const fromInstalled = majorOf(installed?.version);
  if (fromInstalled) return fromInstalled >= 4 ? 4 : 3;
  for (const name of TAILWIND_PACKAGES) {
    const major = majorOf(deps[name]);
    if (major) return major >= 4 ? 4 : 3;
  }
  // `@tailwindcss/*` packages only exist from v4; a JS config is the v3 way.
  if (TAILWIND_PACKAGES.slice(1).some((n) => n in deps)) return 4;
  return config ? 3 : 4;
}

function majorOf(range: unknown): number | null {
  const m = typeof range === 'string' ? /(\d+)/.exec(range) : null;
  return m ? Number(m[1]) : null;
}

const CSS_DIRS = ['src', 'app', 'styles', 'assets', 'resources', 'css', '.'];
const MAX_CSS_FILES = 300;
const MAX_CSS_BYTES = 512 * 1024;
export const SKIP_DIRS = new Set([
  'node_modules',
  '.git',
  'dist',
  'build',
  '.next',
  '.nuxt',
  '.svelte-kit',
  'out',
  'coverage',
]);

/** The project's own stylesheets (not node_modules or build output), at most a few hundred. */
export async function projectCss(root: string): Promise<string[]> {
  const files: string[] = [];
  const seen = new Set<string>();
  for (const d of CSS_DIRS) await collectCss(path.join(root, d), d === '.' ? 1 : 5, files, seen);
  return files;
}

/** v4 themes live in CSS: find `@theme` blocks and read the values the canvas snaps to. */
async function readV4Theme(root: string): Promise<{ theme: Omit<TailwindTheme, 'version'>; files: string[] }> {
  const files = await projectCss(root);
  const theme: Omit<TailwindTheme, 'version'> = {};
  const used: string[] = [];
  for (const file of files) {
    const text = await fs.readFile(file, 'utf8').catch(() => '');
    if (!text.includes('@theme')) continue;
    const parsed = parseThemeCss(text);
    if (!Object.keys(parsed).length) continue;
    used.push(file);
    if (parsed.spacing !== undefined) theme.spacing = parsed.spacing;
    if (parsed.text) theme.text = { ...theme.text, ...parsed.text };
    if (parsed.breakpoints) theme.breakpoints = { ...theme.breakpoints, ...parsed.breakpoints };
  }
  return { theme, files: used };
}

async function collectCss(dir: string, depth: number, out: string[], seen: Set<string>): Promise<void> {
  if (depth < 0 || out.length >= MAX_CSS_FILES) return;
  const entries = await fs.readdir(dir, { withFileTypes: true }).catch(() => []);
  for (const e of entries) {
    const full = path.join(dir, e.name);
    if (e.isDirectory()) {
      if (!SKIP_DIRS.has(e.name) && !e.name.startsWith('.')) await collectCss(full, depth - 1, out, seen);
    } else if (e.isFile() && /\.(css|pcss|postcss)$/.test(e.name) && !seen.has(full)) {
      const stat = await fs.stat(full).catch(() => null);
      if (stat && stat.size <= MAX_CSS_BYTES) {
        seen.add(full);
        out.push(full);
      }
    }
    if (out.length >= MAX_CSS_FILES) return;
  }
}

/**
 * The spacing, font sizes and breakpoints set in `@theme { … }` blocks.
 * Only plain lengths (px, rem) are read; `calc()` and `var()` values are skipped.
 */
export function parseThemeCss(css: string): Omit<TailwindTheme, 'version'> {
  const out: Omit<TailwindTheme, 'version'> = {};
  for (const body of themeBodies(stripComments(css))) {
    for (const [, name, value] of body.matchAll(/--([\w-]+)\s*:\s*([^;]+);?/g)) {
      const px = toPx(value.trim());
      if (px === null) continue;
      if (name === 'spacing') out.spacing = px;
      else if (/^text-[\w-]+$/.test(name) && !name.includes('--')) out.text = { ...out.text, [name.slice(5)]: px };
      else if (name.startsWith('breakpoint-')) out.breakpoints = { ...out.breakpoints, [name.slice(11)]: px };
    }
  }
  return out;
}

/** The top-level declarations of each `@theme { … }`, with nested blocks (`@keyframes`) cut out. */
function* themeBodies(css: string): Generator<string> {
  for (const m of css.matchAll(/@theme\b[^{;]*\{/g)) {
    let depth = 1;
    let body = '';
    for (let i = (m.index ?? 0) + m[0].length; i < css.length && depth > 0; i++) {
      const c = css[i];
      if (c === '{') depth++;
      else if (c === '}') depth--;
      else if (depth === 1) body += c;
    }
    yield body;
  }
}

/** CSS with its comments removed, in one pass (a regex backtracks badly on an unterminated comment). */
export function stripComments(css: string): string {
  let out = '';
  let at = 0;
  for (;;) {
    const start = css.indexOf('/*', at);
    if (start < 0) return out + css.slice(at);
    out += css.slice(at, start);
    const end = css.indexOf('*/', start + 2);
    if (end < 0) return out;
    at = end + 2;
  }
}

function toPx(value: string): number | null {
  const m = /^(-?\d*\.?\d+)(px|rem)$/.exec(value);
  if (!m) return null;
  const n = Number(m[1]);
  return m[2] === 'rem' ? n * 16 : n;
}

async function firstExisting(root: string, names: string[]): Promise<string | null> {
  for (const n of names) if (await isFile(path.join(root, n))) return n;
  return null;
}

async function isFile(file: string): Promise<boolean> {
  return fs.stat(file).then(
    (s) => s.isFile(),
    () => false,
  );
}

async function readJson(file: string): Promise<Record<string, unknown> | null> {
  try {
    return asRecord(JSON.parse(await fs.readFile(file, 'utf8')));
  } catch {
    return null;
  }
}

function asRecord(v: unknown): Record<string, unknown> {
  return typeof v === 'object' && v !== null && !Array.isArray(v) ? (v as Record<string, unknown>) : {};
}
