import path from 'node:path';
import type { CssFramework } from '../../src/shared/edit.ts';
import type { BootstrapTheme, BootstrapUnread, TailwindTheme } from '../../src/shared/project.ts';
import { readProjectFile } from '../ownFile.ts';
import { bounded, goThrough, letOthersIn, noteUnread } from '../readBudget.ts';
import { type BootstrapReading, readAssignments } from './bootstrapTheme.ts';
import { type FromCompiled, filledFromCompiled, readBuild } from './compiledBootstrap.ts';
import { pageLinksBootstrap } from './loose.ts';
import { projectCss, SASS_FILE } from './projectCss.ts';
import { type Statements, statements, together } from './sassSource.ts';
import { detectTailwind } from './tailwind.ts';

const BOOTSTRAP_PACKAGES = ['bootstrap', 'react-bootstrap', 'bootstrap-vue', 'bootstrap-vue-next', 'ngx-bootstrap'];

interface CssFinding {
  css: CssFramework;
  tailwind?: TailwindTheme;
  bootstrap?: BootstrapTheme;
  note: string;
}

/** What stands in for the values the Sass reader gave up on: the compiled CSS, then the live page, then the defaults. */
function restNote({ classes, sheets }: FromCompiled, ask: BootstrapUnread): string {
  const asks = Object.keys(ask).length > 0;
  if (!classes.length)
    return asks
      ? "so the canvas asks the live page for those and keeps Bootstrap's defaults where it can't"
      : "so those stay at Bootstrap's defaults";
  const taken = `so the canvas takes ${classes.join(', ')} from the compiled CSS (${sheets.join(', ')})`;
  return asks ? `${taken}, asks the live page for the rest and keeps Bootstrap's defaults where it can't` : taken;
}

/** What a Bootstrap project's Sass says, in words: what the canvas uses of it, and what it set but couldn't be read. */
function bootstrapNote(title: string, read: BootstrapReading & { from: FromCompiled }): string {
  const { set, unread, ask, from } = read;
  const parts = [];
  if (set.length)
    parts.push(`its Sass sets ${set.join(', ')}, which the canvas uses; the rest is at Bootstrap's defaults`);
  if (unread.length) parts.push(`it can't read ${unread.join(', ')}, ${restNote(from, ask)}`);
  return `${title}: ${parts.join('; ')}.`;
}

/** What was taken from a build where no Sass sets anything, and what the live page is asked for, in words. */
function buildNote(title: string, { classes, sheets }: FromCompiled, ask: BootstrapUnread): string {
  const asks = Object.keys(ask).length > 0;
  const rest = asks ? "asks the live page for the rest and keeps Bootstrap's defaults where it can't" : '';
  if (classes.length) {
    const taken = `there is no Sass, so the canvas takes ${classes.join(', ')} from the compiled CSS (${sheets.join(', ')})`;
    return `${title}: ${taken}${asks ? `, ${rest}` : "; the rest is at Bootstrap's defaults"}.`;
  }
  return asks
    ? `${title}: no Sass sets its values and there is no built CSS to read, so the canvas asks the live page for them and keeps Bootstrap's defaults where it can't.`
    : `${title}, with its default spacing and type scale.`;
}

/** A project with no Sass that says anything: its customised build, then the live page for what that doesn't settle. */
async function buildFinding(root: string, title: string): Promise<CssFinding> {
  const { theme, from, ask } = await readBuild(root);
  const bootstrap = Object.keys(ask).length > 0 ? { ...theme, unread: ask } : theme;
  return {
    css: 'bootstrap',
    ...(Object.keys(bootstrap).length > 0 && { bootstrap }),
    note: buildNote(title, from, ask),
  };
}

const NOTHING_SET: Statements = { found: [], items: [] };
const NOTHING_READ: BootstrapReading = { theme: {}, set: [], unread: [], ask: {} };

/** What the Sass of every file together sets, each gone through by itself. */
async function readSass(root: string, files: string[]): Promise<BootstrapReading> {
  const said: Statements[] = [];
  for (const file of files) {
    const text = await readProjectFile(file).catch(() => '');
    said.push(goThrough(path.relative(root, file), 'sass', text, statements, NOTHING_SET));
    await letOthersIn();
  }
  const all = together(said);
  const length = all.reduce((sum, { name, value }) => sum + name.length + value.length, 0);
  const read = bounded(length, () => readAssignments(all));
  if (read.read) return read.value;
  noteUnread('what the Sass variables come to');
  return NOTHING_READ;
}

/** Bootstrap's finding: what the project's own Sass changes is used, and what it sets but can't be read is said. */
async function bootstrapFinding(root: string, title: string): Promise<CssFinding> {
  const files = await projectCss(root, SASS_FILE);
  if (!files.length) return buildFinding(root, title);
  const parsed = await readSass(root, files);
  if (!parsed.set.length && !parsed.unread.length) return buildFinding(root, title);
  const read = await filledFromCompiled(root, parsed, files);
  const bootstrap = Object.keys(read.ask).length > 0 ? { ...read.theme, unread: read.ask } : read.theme;
  return {
    css: 'bootstrap',
    ...(Object.keys(bootstrap).length > 0 && { bootstrap }),
    note: bootstrapNote(title, read),
  };
}

/** The project's CSS framework. Tailwind wins when a project has both. */
export async function detectCss(root: string, deps: Record<string, unknown>): Promise<CssFinding> {
  const found = await detectTailwind(root, deps);
  if (found) return { css: 'tailwind', ...found };
  if (BOOTSTRAP_PACKAGES.some((name) => name in deps)) return bootstrapFinding(root, 'Bootstrap from package.json');
  if (await pageLinksBootstrap(root)) return bootstrapFinding(root, 'Bootstrap found linked in the index page');
  return { css: 'none', note: 'No CSS framework detected; edits use plain CSS values.' };
}
