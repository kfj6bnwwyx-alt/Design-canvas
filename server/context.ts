import fs from 'node:fs/promises';
import path from 'node:path';
import type { FileValue, ProjectContext, ProjectFolder, ThemeSwitch } from '../src/shared/context.ts';
import type { ProjectInfo } from '../src/shared/project.ts';
import { isFile } from './detect/files.ts';
import { findGenerated, generatedNotes } from './detect/generated.ts';
import { projectCss, SASS_FILE, SKIP_DIRS } from './detect/projectCss.ts';
import { type Statements, statements } from './detect/sassSource.ts';
import { stripComments } from './detect/themeCss.ts';
import { detectProject } from './detect.ts';
import { configValues, sassValues } from './fileValues.ts';
import { isFileError, readOwnFile, readProjectFile } from './ownFile.ts';
import { goThrough, notingUnread, unreadNote } from './readBudget.ts';
import { pageDeclarations, rootDeclarations } from './rootDeclarations.ts';
import { nextOf } from './textScan.ts';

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

const CANVAS_FILES = '.canvas/';
const MAX_MEDIA_WIDTHS = 12;

/** Min and max widths (px, em and rem at 16px) named in the CSS's `@media` queries, each once, smallest first, a dozen at most. */
export function mediaWidths(css: string): number[] {
  const widths = new Set<number>();
  for (const [, query] of css.matchAll(/@media\b([^{;]*)/g)) {
    for (const [, n, unit] of query.matchAll(/\bwidth\s*(?::|[<>]=?)\s*(\d+(?:\.\d+)?|\.\d+)(px|em|rem)\b/g)) {
      widths.add(Math.round(Number(n) * (unit === 'px' ? 1 : 16)));
    }
  }
  return [...widths].sort((a, b) => a - b).slice(0, MAX_MEDIA_WIDTHS);
}

/** Breakpoints of a project with no CSS framework: the widths its own media queries use, named by their width. */
function ownBreakpoints(css: string): Record<string, number> {
  return Object.fromEntries(mediaWidths(css).map((w) => [`${w}px`, w]));
}

/** What to say about the folder itself, in words that are true of it and never name a path. */
function folderGaps(project: ProjectInfo, folder: ProjectFolder, hasPackage: boolean): string[] {
  const out: string[] = [];
  if (!folder.canvasFiles) {
    out.push(
      'Nothing is saved: the project folder is a home or root folder, so the canvas keeps no .canvas/ there. The board works for this session.',
    );
  }
  if (!hasPackage) {
    out.push(
      project.css === 'none'
        ? 'No package.json was found in the project folder or above it, and no Tailwind or Bootstrap in its files, so no framework was detected and edits are plain CSS values with no scale snapping. Tokens are the custom properties on :root in its stylesheets and breakpoints are the @media widths they use, both read as text.'
        : "No package.json was found in the project folder or above it; the CSS framework was read from the folder's own files.",
    );
  }
  return out;
}

/** The project's own stylesheets without their comments, each under its path in the project. */
export async function readStyles(root: string): Promise<{ file: string; css: string }[]> {
  return Promise.all(
    (await projectCss(root)).map(async (f) => ({
      file: path.relative(root, f).split(path.sep).join('/'),
      css: stripComments(await readProjectFile(f).catch(() => '')),
    })),
  );
}

/**
 * Gather the project context (SPEC.md section 7) from files, as text: tokens
 * and theme switching from the project's CSS, a component index from the file
 * tree, and pointers to its convention docs. Never runs project code, and
 * never says an absolute path: `folder` is the project folder the canvas was
 * given (the detected root, or the folder itself when nothing was detected),
 * `saved` whether the canvas keeps its own files there.
 */
export async function buildContext(
  project: ProjectInfo,
  folder: string | null = project.root,
  saved = true,
  stylesOf = readStyles,
): Promise<ProjectContext> {
  const { value: context, unread } = await notingUnread(() => gather(project, folder, saved, stylesOf));
  // What the detection couldn't read either is in its own note.
  const more = unreadNote(unread.filter((name) => !project.notes.some((note) => note.includes(name))));
  return more ? { ...context, gaps: [...context.gaps, more] } : context;
}

async function gather(
  project: ProjectInfo,
  folder: string | null,
  saved: boolean,
  stylesOf: typeof readStyles,
): Promise<ProjectContext> {
  const gaps = ['Screenshots of edited elements are not captured yet.'];
  const detected = project.root !== null;
  if (!folder) {
    return {
      project: { ...project, root: null },
      folder: { detected: false, canvasFiles: null },
      breakpoints: {},
      tokens: {},
      tokenFiles: {},
      components: [],
      docs: [],
      theme: null,
      gaps: [...gaps, 'No project folder was given.'],
    };
  }
  const root = folder;
  const styles = await stylesOf(root);
  const text = styles.map((s) => s.css).join('\n');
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
        : ownBreakpoints(text);
  if (project.css === 'tailwind' && project.tailwind?.version === 3) {
    gaps.push(
      "Tailwind 3 config values written out in the file are read (spacing, font sizes, radii, screens, colour names); anything computed isn't, and the defaults stand in for it.",
    );
  }
  const fileValues = await readFileValues(root, project, config);
  const where: ProjectFolder = { detected, canvasFiles: saved ? CANVAS_FILES : null };
  gaps.push(...folderGaps(project, where, pkg !== ''));
  const declaredIn = tokenFiles(styles);
  const components = await componentsByFileName(root, project.framework === 'angular');
  const generated = await findGenerated(root, [...Object.values(declaredIn).flat(), ...components.map((c) => c.file)]);

  return {
    project: { ...project, root: detected ? '.' : null, notes: [...project.notes, ...generatedNotes(generated)] },
    folder: where,
    breakpoints,
    tokens: tokensOf(styles),
    ...(fileValues.length > 0 && { fileValues }),
    tokenFiles: declaredIn,
    components,
    generated,
    docs: await findDocs(root),
    theme: themeSwitch(text, pkg, config, project),
    gaps,
  };
}

async function readFileValues(root: string, project: ProjectInfo, config: string): Promise<FileValue[]> {
  const sheets = await projectCss(root, SASS_FILE);
  const said: Statements[] = [];
  for (const sheet of sheets) {
    const text = await readProjectFile(sheet).catch(() => '');
    said.push(goThrough(path.relative(root, sheet), 'sass', text, statements, { found: [], items: [] }));
  }
  const theme = project.tailwind?.version === 3 ? goThrough('tailwind.config', 'values', config, configValues, []) : [];
  return [...theme, ...sassValues(said)];
}

const NONE: ReadonlyMap<string, string> = new Map();

/** CSS custom properties declared on the root (`:root`, `html`, `@theme`), each with its last declared text; see `rootDeclarations`. */
export const readTokens = (css: string): Record<string, string> => tokensOf([{ file: '', css }]);

/** The same of every sheet, a later one's text over an earlier's, each gone through by itself. */
function tokensOf(styles: { file: string; css: string }[]): Record<string, string> {
  const all = new Map<string, string>();
  for (const { file, css } of styles) {
    for (const [name, value] of goThrough(file, 'tokens', css, rootDeclarations, NONE)) all.set(name, value);
  }
  return Object.fromEntries([...all].slice(0, MAX_TOKENS).map(([name, value]) => [name, value.slice(0, 200)]));
}

/** Most files one token is said to be declared in. */
const MAX_DECLARING_FILES = 10;

/** For each token, the files whose `:root`, `html`, `@theme` or `body` rules declare it, in the order given. */
export function tokenFiles(files: { file: string; css: string }[]): Record<string, string[]> {
  const out: Record<string, string[]> = {};
  for (const { file, css } of files) {
    for (const name of [...goThrough(file, 'page', css, pageDeclarations, NONE).keys()].slice(0, MAX_TOKENS)) {
      const where = out[name] ?? [];
      if (where.length < MAX_DECLARING_FILES) out[name] = [...where, file];
    }
  }
  return out;
}

/** `@custom-variant dark (&:where(.dark, .dark *))`: Tailwind 4's dark mode by a class. */
function hasDarkVariant(css: string): boolean {
  const [dark, closed] = [nextOf(css, /\.dark\b/g), nextOf(css, /\)/g)];
  return [...css.matchAll(/@custom-variant\s+dark\s*\(/g)].some((m) => {
    const from = m.index + m[0].length;
    return dark(from) < closed(from);
  });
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
  const v4ClassVariant = hasDarkVariant(css);
  const v3ClassMode = /darkMode\s*:\s*(?:\[\s*)?["'](class|selector)["']/.test(config);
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

/** A plain `.ts` file that could hold an Angular component: Angular 20's style guide dropped the `.component` suffix. */
const PLAIN_TS = /^(.+?)\.ts$/;
const NOT_A_COMPONENT_FILE =
  /\.(test|spec|stories|d|config|routes|module|service|pipe|directive|guard)$|^(index|main)$/;
/** How much of a file is read to see whether it declares a component. */
const DECLARATION_BYTES = 64 * 1024;

/** The component a plain `.ts` file declares with `@Component(`, named by its class; null for any other file. */
async function decoratedComponent(root: string, file: string, name: string): Promise<string | null> {
  const stem = PLAIN_TS.exec(name)?.[1];
  if (!stem || NOT_A_COMPONENT_FILE.test(stem)) return null;
  const text = await readOwnFile(root, file, DECLARATION_BYTES).catch(() => null);
  if (!text || !/@Component\s*\(/.test(text)) return null;
  return /\bclass\s+([A-Za-z_$][\w$]*)/.exec(text.slice(text.indexOf('@Component')))?.[1] ?? pascal(stem);
}

type Component = { name: string; file: string };

const entriesOf = (dir: string) => fs.readdir(dir, { withFileTypes: true }).catch(() => []);

/** The component a file holds, by its name or, in an Angular project, by what it declares. */
async function fileComponent(root: string, file: string, angular: boolean): Promise<string | null> {
  const name = path.basename(file);
  return componentName(name) ?? (angular ? await decoratedComponent(root, file, name) : null);
}

async function collectComponents(
  root: string,
  dir: string,
  depth: number,
  out: Component[],
  angular: boolean,
): Promise<void> {
  if (depth < 0) return;
  for (const e of await entriesOf(dir)) {
    if (out.length >= MAX_COMPONENTS) return;
    const full = path.join(dir, e.name);
    if (e.isDirectory()) {
      if (worthEntering(e.name)) await collectComponents(root, full, depth - 1, out, angular);
      continue;
    }
    const name = await fileComponent(root, full, angular);
    if (name) out.push({ name, file: path.relative(root, full) });
  }
}

/** A guess at the project's components, by the names of the files in its component folders (`canvas://context`). */
async function componentsByFileName(root: string, angular: boolean): Promise<Component[]> {
  const out: Component[] = [];
  for (const d of COMPONENT_DIRS) await collectComponents(root, path.join(root, d), 6, out, angular);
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

type Styles = Awaited<ReturnType<typeof readStyles>>;

/** A read kept for as long as a context is, and read again when it failed or is old, or for another folder. */
function keptFor<T>(read: (key: string) => Promise<T>): (key: string) => Promise<T> {
  let cached: { at: number; key: string; value: Promise<T> } | null = null;
  return (key) => {
    if (cached && cached.key === key && Date.now() - cached.at < CONTEXT_TTL) return cached.value;
    const value = read(key);
    cached = { at: Date.now(), key, value };
    value.catch(() => (cached = null));
    return value;
  };
}

/**
 * The project context, rebuilt at most every few seconds, since it reads the project's CSS and file tree. `styles` is
 * the sheets it was built from, for what else asks about them in that time.
 */
export function contextCache(project: string, saved = true) {
  const styles: (root: string) => Promise<Styles> = keptFor(readStyles);
  const context = keptFor(async (folder) => {
    const info = await detectProject(folder);
    return buildContext(info, info.root ?? path.resolve(folder), saved, styles);
  });
  return Object.assign((): Promise<ProjectContext> => context(project), { styles });
}
