import fs from 'node:fs/promises';
import path from 'node:path';
import type { ProjectContext, ThemeSwitch } from '../src/shared/context.ts';
import type { ProjectInfo } from '../src/shared/project.ts';
import { projectCss, SKIP_DIRS } from './detect/projectCss.ts';
import { stripComments } from './detect/themeCss.ts';
import { detectProject } from './detect.ts';
import { readOwnFile, writeOwnFile } from './ownFile.ts';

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
      components: [],
      docs: [],
      theme: null,
      gaps: [...gaps, 'No project folder found.'],
    };
  }
  const css = await Promise.all((await projectCss(root)).map((f) => fs.readFile(f, 'utf8').catch(() => '')));
  const text = stripComments(css.join('\n'));
  const pkg = await fs.readFile(path.join(root, 'package.json'), 'utf8').catch(() => '');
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
    gaps.push("Tailwind 3 config values (custom spacing, screens, colours) aren't read; defaults are listed.");
  }

  return {
    project,
    breakpoints,
    tokens: readTokens(text),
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

async function componentIndex(root: string): Promise<{ name: string; file: string }[]> {
  const out: { name: string; file: string }[] = [];
  const walk = async (dir: string, depth: number) => {
    if (depth < 0 || out.length >= MAX_COMPONENTS) return;
    const entries = await fs.readdir(dir, { withFileTypes: true }).catch(() => []);
    for (const e of entries) {
      if (out.length >= MAX_COMPONENTS) return;
      const full = path.join(dir, e.name);
      if (e.isDirectory()) {
        if (!SKIP_DIRS.has(e.name) && !e.name.startsWith('.')) await walk(full, depth - 1);
        continue;
      }
      const m = COMPONENT_FILE.exec(e.name);
      // Plain .ts only counts as Angular's `*.component.ts`; tests, stories and entry files never do.
      if (!m || (m[3] === 'ts' && !m[2]) || /\.(test|spec|stories)$|^(index|main)$/.test(m[1])) continue;
      out.push({ name: pascal(m[1]), file: path.relative(root, full) });
    }
  };
  for (const d of COMPONENT_DIRS) await walk(path.join(root, d), 6);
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

async function firstText(root: string, names: string[]): Promise<string> {
  for (const n of names) {
    // A link here could hand Claude any file as if it were the project's notes.
    const text = await readOwnFile(root, path.join(root, n));
    if (text !== null) return text;
  }
  return '';
}

async function isFile(file: string): Promise<boolean> {
  return fs.stat(file).then(
    (s) => s.isFile(),
    () => false,
  );
}

const CONTEXT_TTL = 5000;

/**
 * The project context, rebuilt at most every few seconds (it reads the
 * project's CSS and file tree) and mirrored into `.canvas/context.json`.
 */
export function contextCache(project: string): () => Promise<ProjectContext> {
  let cached: { at: number; value: Promise<ProjectContext> } | null = null;
  return () => {
    if (cached && Date.now() - cached.at < CONTEXT_TTL) return cached.value;
    const value = detectProject(project).then(async (info) => {
      const ctx = await buildContext(info);
      if (info.root) {
        const file = path.join(info.root, '.canvas', 'context.json');
        await writeOwnFile(info.root, file, `${JSON.stringify(ctx, null, 2)}\n`).catch(() => {});
      }
      return ctx;
    });
    cached = { at: Date.now(), value };
    value.catch(() => (cached = null));
    return value;
  };
}
