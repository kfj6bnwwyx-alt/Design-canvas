import fs from 'node:fs/promises';
import path from 'node:path';
import type { ProjectContext, ThemeSwitch } from '../src/shared/context.ts';
import type { ProjectInfo } from '../src/shared/project.ts';
import { isFile } from './detect/files.ts';
import { projectCss, SKIP_DIRS } from './detect/projectCss.ts';
import { stripComments } from './detect/themeCss.ts';
import { detectProject } from './detect.ts';
import { isFileError, readOwnFile, readProjectFile } from './ownFile.ts';

const TAILWIND_BREAKPOINTS = { sm: 640, md: 768, lg: 1024, xl: 1280, '2xl': 1536 };
const BOOTSTRAP_BREAKPOINTS = { sm: 576, md: 768, lg: 992, xl: 1200, xxl: 1400 };
const MAX_TOKENS = 300;
const MAX_COMPONENTS = 500;
const DOC_NAMES = [
  'CLAUDE.md',
  'AGENTS.md',
  'DESIGN.md',
  'PRODUCT.md',
  'STYLEGUIDE.md',
  'STYLE_GUIDE.md',
  'CONTRIBUTING.md',
];
const COMPONENT_DIRS = ['src', 'app', 'components', 'lib', 'pages', 'ui'];
const COMPONENT_FILE = /^(.+?)(\.component)?\.(tsx|jsx|vue|svelte|astro|ts)$/;

/**
 * Gather the project context (SPEC.md section 7) from files, as text: tokens
 * and theme switching from the project's CSS, a component index from the file
 * tree, and pointers to its convention docs. Never runs project code.
 */
export async function buildContext(project: ProjectInfo): Promise<ProjectContext> {
  const root = project.root;
  const gaps = ['Screenshots of edited elements are not captured yet.'];
  if (!root) {
    return {
      project,
      breakpoints: {},
      tokens: {},
      tokenFiles: {},
      components: [],
      docs: [],
      theme: null,
      gaps: [...gaps, 'No project folder found.'],
    };
  }
  const cssFiles = await projectCss(root);
  const css = await Promise.all(cssFiles.map((f) => readProjectFile(f).catch(() => '')));
  const text = stripComments(css.join('\n'));
  const pkg = await readProjectFile(path.join(root, 'package.json')).catch(() => '');
  const config = await firstText(root, [
    'tailwind.config.js',
    'tailwind.config.ts',
    'tailwind.config.mjs',
    'tailwind.config.cjs',
  ]);

  const breakpoints =
    project.css === 'tailwind'
      ? { ...TAILWIND_BREAKPOINTS, ...project.tailwind?.breakpoints }
      : project.css === 'bootstrap'
        ? BOOTSTRAP_BREAKPOINTS
        : {};
  if (project.css === 'tailwind' && project.tailwind?.version === 3) {
    gaps.push(
      "Tailwind 3 config values written out in the file are read (spacing, font sizes, radii, screens, colour names); anything computed isn't, and the defaults stand in for it.",
    );
  }

  return {
    project,
    breakpoints,
    tokens: readTokens(text),
    tokenFiles: tokenFiles(cssFiles.map((f, i) => ({ file: path.relative(root, f), css: stripComments(css[i]) }))),
    components: await componentIndex(root),
    docs: await findDocs(root),
    theme: themeSwitch(text, pkg, config, project),
    gaps,
  };
}

/** CSS custom properties declared in `:root`, `html` and `@theme` blocks. */
export function readTokens(css: string): Record<string, string> {
  const tokens: Record<string, string> = {};
  // No pattern overlaps another before the brace, so a long run without `{` can't backtrack.
  for (const block of css.matchAll(/(?:(?::root|\bhtml)\s*|@theme\b[^{]*)\{([^{}]*)\}/g)) {
    for (const [, name, value] of block[1].matchAll(/(--[\w-]+)\s*:\s*([^;]+);?/g)) {
      if (Object.keys(tokens).length >= MAX_TOKENS) return tokens;
      tokens[name] = value.trim().slice(0, 200);
    }
  }
  return tokens;
}

/** Most files one token is said to be declared in. */
const MAX_DECLARING_FILES = 10;

/** For each token, the files whose `:root`, `html` or `@theme` rules declare it, in the order given. */
export function tokenFiles(files: { file: string; css: string }[]): Record<string, string[]> {
  const out: Record<string, string[]> = {};
  for (const { file, css } of files) {
    for (const name of Object.keys(readTokens(css))) {
      const where = out[name] ?? [];
      if (where.length < MAX_DECLARING_FILES) out[name] = [...where, file];
    }
  }
  return out;
}

/**
 * How the app switches theme. Class first (Tailwind's `dark`, a `.dark`
 * selector), then an attribute (`[data-theme=…]`, Bootstrap 5.3's
 * `data-bs-theme`), then only the media query; null when there's no dark mode.
 */
export function themeSwitch(css: string, pkg: string, config: string, project: ProjectInfo): ThemeSwitch | null {
  const attr = (name: string) => [
    ...new Set([...css.matchAll(new RegExp(`\\[${name}=["']?([\\w-]+)["']?\\]`, 'g'))].map((m) => m[1])),
  ];
  const bs = attr('data-bs-theme');
  if (bs.length || (project.css === 'bootstrap' && /"bootstrap"\s*:\s*"[^"]*5\.[3-9]/.test(pkg))) {
    return { kind: 'attribute', name: 'data-bs-theme', values: [...new Set(['light', 'dark', ...bs])] };
  }
  const dataTheme = attr('data-theme');
  if (dataTheme.length) return { kind: 'attribute', name: 'data-theme', values: dataTheme };
  const v4ClassVariant = /@custom-variant\s+dark\s*\([^)]*\.dark\b/.test(css);
  const v3ClassMode = /darkMode\s*:\s*\[?\s*["'](class|selector)["']/.test(config);
  if (v4ClassVariant || v3ClassMode || /(^|[\s,}])\.dark[\s.:{,>[]/m.test(css))
    return { kind: 'class', className: 'dark' };
  if (/prefers-color-scheme\s*:\s*dark/.test(css) || (project.css === 'tailwind' && /\bdark:/.test(css))) {
    return { kind: 'media' };
  }
  return null;
}

/** A file's component, if it holds one. Plain .ts only counts as Angular's `*.component.ts`; tests, stories and entry files never do. */
function componentName(file: string): string | null {
  const m = COMPONENT_FILE.exec(file);
  if (!m || (m[3] === 'ts' && !m[2]) || /\.(test|spec|stories)$|^(index|main)$/.test(m[1])) return null;
  return pascal(m[1]);
}

const worthEntering = (folder: string) => !SKIP_DIRS.has(folder) && !folder.startsWith('.');

type Component = { name: string; file: string };

const entriesOf = (dir: string) => fs.readdir(dir, { withFileTypes: true }).catch(() => []);

async function collectComponents(root: string, dir: string, depth: number, out: Component[]): Promise<void> {
  if (depth < 0) return;
  for (const e of await entriesOf(dir)) {
    if (out.length >= MAX_COMPONENTS) return;
    const full = path.join(dir, e.name);
    const name = componentName(e.name);
    if (e.isDirectory()) {
      if (worthEntering(e.name)) await collectComponents(root, full, depth - 1, out);
    } else if (name) out.push({ name, file: path.relative(root, full) });
  }
}

async function componentIndex(root: string): Promise<Component[]> {
  const out: Component[] = [];
  for (const d of COMPONENT_DIRS) await collectComponents(root, path.join(root, d), 6, out);
  return out;
}

const pascal = (s: string) => s.replace(/(^|[-_.\s]+)(\w)/g, (_, _sep, c: string) => c.toUpperCase());

async function findDocs(root: string): Promise<string[]> {
  const found: string[] = [];
  for (const name of DOC_NAMES) if (await isFile(path.join(root, name))) found.push(name);
  const docs = await fs.readdir(path.join(root, 'docs')).catch(() => []);
  for (const name of docs) if (/^(design|style|ui|brand)[\w-]*\.md$/i.test(name)) found.push(`docs/${name}`);
  return found;
}

function tooLargeIsNone(err: unknown): null {
  if (isFileError(err)) throw err;
  return null;
}

async function firstText(root: string, names: string[]): Promise<string> {
  for (const n of names) {
    // A link here could hand Claude any file as if it were the project's notes.
    const text = await readOwnFile(root, path.join(root, n)).catch(tooLargeIsNone);
    if (text !== null) return text;
  }
  return '';
}

const CONTEXT_TTL = 5000;

/** The project context, rebuilt at most every few seconds, since it reads the project's CSS and file tree. */
export function contextCache(project: string): () => Promise<ProjectContext> {
  let cached: { at: number; value: Promise<ProjectContext> } | null = null;
  return () => {
    if (cached && Date.now() - cached.at < CONTEXT_TTL) return cached.value;
    const value = detectProject(project).then(buildContext);
    cached = { at: Date.now(), value };
    value.catch(() => (cached = null));
    return value;
  };
}
