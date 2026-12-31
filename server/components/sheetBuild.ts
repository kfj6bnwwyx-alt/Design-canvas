// Whether a page for component sheets can be put in a project: a React app that Vite serves by itself, whose build is
// known to take only the pages it names (SPEC.md "The component sheet"). A sheet must never ship with the app, so any
// doubt is a no, with the reason. The project's config is read as text and never run.

import { builtinModules } from 'node:module';
import path from 'node:path';
import { SHEET_FOLDER } from '../../src/shared/componentSheet.ts';
import { asRecord, firstExisting, readJson } from '../detect/files.ts';
import { exportedObjectAt, isPartial, type Lit, readLiteralAt } from '../detect/jsLiteral.ts';
import { loadsEachModule } from '../detect/unbundled.ts';
import { detectVersions } from '../detect/versions.ts';
import { devBase, returnedObjectAt, VITE_CONFIGS } from '../detect/viteHmr.ts';
import { readProjectFile } from '../ownFile.ts';
import { goThrough } from '../readBudget.ts';
import type { Span } from './codeSpans.ts';
import { BuildScripts } from './sheetCommands.ts';
import { SourceCode } from './sourceCode.ts';

/** The address the app is served under, or why there can be no page: null where a sheet has nothing to do with Vite. */
export type SheetPlace = { base: string } | { why: string | null };

const MAX_CONFIG = 256 * 1024;
/** The files of the project's own its config is made of. */
const MAX_FILES = 10;
const MAX_INPUTS = 50;

const TAKES_ALL = 'This project’s build takes every HTML file it has, so a sheet would ship with the app.';
const unsure = (what: string): string =>
  `The canvas can’t tell what this project’s build takes (${what.slice(0, 100)}), so no sheet page is written.`;

const UNREAD = unsure('its Vite config couldn’t be read');
const MANY = unsure('its Vite config is made of many files');

/** What a Vite config may be made with that is known to add no page to a build. */
const KNOWN = [
  /^vite$/,
  /^vitest(\/|$)/,
  /^@vitejs\/plugin-/,
  /^@tailwindcss\/vite$/,
  /^@(emotion|swc|babel)\//,
  /^@storybook\/addon-vitest\//,
  /^@sentry\/vite-plugin$/,
  /^@tanstack\/(router-plugin|router-vite-plugin)(\/|$)/,
  /^@vanilla-extract\/vite-plugin$/,
  /^@rolldown\/plugin-babel$/,
  /^babel-plugin-react-compiler$/,
  /^vite-(tsconfig-paths|plugin-(svgr|pwa|checker|eslint|mkcert|compression2?|dts|inspect|node-polyfills|restart))$/,
  /^(rollup-plugin-visualizer|unplugin-(icons|auto-import)|lovable-tagger|autoprefixer|tailwindcss|dotenv)(\/|$)/,
  /^visual-canvas\/vite$/,
];
const isKnown = (name: string): boolean =>
  name.startsWith('node:') || builtinModules.includes(name) || KNOWN.some((known) => known.test(name));

const read = (file: string, max = MAX_CONFIG): Promise<string | null> => readProjectFile(file, max).catch(() => null);

const EXTENSIONS = ['', '.ts', '.js', '.mjs', '.mts', '.cjs', '/index.ts', '/index.js'];

async function ownFile(from: string, name: string): Promise<string | null> {
  const found = await firstExisting(
    path.dirname(from),
    EXTENSIONS.map((ending) => name + ending),
  );
  return found && path.join(path.dirname(from), found);
}

/** What a file imports, by the names written out; null where one is worked out. */
function importsOf(source: SourceCode): string[] | null {
  const { code } = source;
  if (/\b(?:import|require)\s?\(\s*[^"'\s]/.test(code)) return null;
  const at = Array.from(code.matchAll(/\b(?:from\s?|import\s?\(?\s?|require\s?\(\s?)(?=["'])/g));
  return at.map((m) => source.string(m.index + m[0].length));
}

/** What in one of the config's files may be anything: words that find files, or put another config in. */
const FINDS = /\b(?:glob|globSync|globby|globbySync|readdir|readdirSync)\b/;
/** What copies, whatever it is called on or renamed to. `cp` is also what some call the module that runs commands. */
const COPIES =
  /\b(?:emitFile|cpSync|copyFile\w*|symlink\w*)\b|(?<!\bas )(?<!\b(?:import|const|let|var) )\bcp\b(?!\s?\.)/;
/** The same, or what runs a command, by its name as a string. */
const BY_NAME = /\[\s*["'`](?:cp|cpSync|copyFile\w*|symlink\w*|exec\w*|spawn\w*|fork)["'`]/;
/** What runs a command. A pattern has an `exec` too. */
const RUNS = /\b(?:execSync|execFile\w*|spawn\w*)\b|(?<![.\w])(?:exec|fork)\b/g;
const RUNS_ANY = /\b(?:exec|execSync|execFile\w*|spawn\w*|fork)\b/g;
/** Taking names out of a module as they are, which runs nothing. */
const TAKEN = /\b(?:import|const|let|var)\s?\{[\w\s,]*\}/g;
/** Asking git something, as for a version, and nothing after it. Its other commands may write files. */
const ASKS_GIT =
  /^git(?:$|\s+(?:branch|describe|diff|log|rev-list|rev-parse|show|status|symbolic-ref|tag)\b[^&|;`$<>\n]*$)/;

/** Whether a config's code may put files in a build itself, or run what may. */
function putsFiles(text: string, source: SourceCode): boolean {
  const { code } = source;
  if (COPIES.test(code) || BY_NAME.test(text)) return true;
  const taken = Array.from(code.matchAll(TAKEN))
    // One given another name may run anywhere.
    .filter((m) => !/\sas\s/.test(m[0]))
    .map((m) => [m.index, m.index + m[0].length]);
  return Array.from(code.matchAll(/\bchild_process\b/.test(text) ? RUNS_ANY : RUNS)).some((m) => {
    if (taken.some(([from, to]) => m.index > from && m.index < to)) return false;
    const asked = /^\s?\(\s?(?=["'`])/.exec(code.slice(m.index + m[0].length, m.index + m[0].length + 9));
    return !asked || !ASKS_GIT.test(source.string(m.index + m[0].length + asked[0].length));
  });
}

const HIDDEN_KEY = /["'](?:input|rollupOptions|rolldownOptions|publicDir|root|base)["']\s*:/;

/** What an `input` is made of besides strings: ways to write a path, and the names it gives its pages. */
const WAYS = /\b(?:path|resolve|join|__dirname|fileURLToPath|new|URL|import|meta|url|dirname|process|cwd)\b/g;

/** Why an `input` whose value is this may take a sheet, or null when it names its pages and a sheet isn't one. */
function whyInput(source: SourceCode, [from, to]: Span): string | null {
  const said = source.code
    .slice(from, to)
    .replace(/[\w$]+\s*:/g, '')
    .replace(WAYS, '');
  if (/[A-Za-z_$`]|\.\.\./.test(said)) return unsure('its input');
  const written = source.written(from, to);
  return written.includes('*') ? TAKES_ALL : null;
}

function whyInputs(source: SourceCode): string | null {
  const { code } = source;
  if (/\binput\b(?!\s*:)/.test(code)) return unsure('its input');
  const other = /\b(rollupOptions|rolldownOptions)\b(?!\s*:\s*\{)/.exec(code);
  if (other) return unsure(other[1]);
  const inputs = [...code.matchAll(/\binput\s*:/g)];
  if (inputs.length > MAX_INPUTS) return unsure('its input');
  for (const m of inputs) {
    const from = m.index + m[0].length;
    // Its value ends where what holds it goes on or closes.
    const why = whyInput(source, [from, endOf(code, from)]);
    if (why) return why;
  }
  return null;
}

/** Where a value that starts at `from` ends: at a comma, or where what it is in closes. */
function endOf(code: string, from: number): number {
  let depth = 0;
  for (let at = from; at < code.length; at++) {
    if ('([{'.includes(code[at])) depth++;
    else if (')]}'.includes(code[at]) && --depth < 0) return at;
    else if (!depth && ',;'.includes(code[at])) return at;
  }
  return code.length;
}

/** What one of the config's files says of the build that isn't certain to leave a sheet out, or null. */
function whyFile(text: string, source: SourceCode): string | null {
  if (source.unsure.length || HIDDEN_KEY.test(text)) return unsure('its Vite config');
  const { code } = source;
  if (/\binput\b|\brollupOptions\b|\brolldownOptions\b/.test(code) && FINDS.test(code)) return TAKES_ALL;
  if (FINDS.test(code)) return unsure('its Vite config looks for files');
  if (putsFiles(text, source)) return unsure('its Vite config copies files or runs something');
  if (text.includes(SHEET_FOLDER)) return unsure('its Vite config names the sheet’s folder');
  if (/\bmergeConfig\b/.test(code)) return unsure('mergeConfig');
  const folder = /\bpublicDir\b(?!\s*:\s*false\b)/.exec(code);
  if (folder && !/publicDir\s*:\s*(["'])(?!src\b|\.\/src\b)(?:\.\/)?\w[\w/-]*\1/.test(text)) return unsure('publicDir');
  return whyInputs(source);
}

interface ConfigRead {
  why: string | null;
  /** All of its files' code. */
  code: string;
}

/** The canvas's own plugin, imported from a checkout of it rather than by its name. */
const isOurs = async (file: string): Promise<boolean> =>
  file.endsWith(`${path.sep}adapters${path.sep}vite.ts`) &&
  (await readJson(path.join(path.dirname(file), '../package.json')))?.name === 'visual-canvas';

/** The project's own files one of the config's imports, or why what it imports can't be told. */
async function followed(file: string, source: SourceCode): Promise<string[] | string> {
  const names = importsOf(source);
  if (!names) return unsure('its Vite config');
  const other = names.find((name) => !name.startsWith('.') && !isKnown(name));
  if (other !== undefined) return unsure(`its Vite config uses ${other}`);
  const own = [...new Set(names)].filter((name) => name.startsWith('.') && !name.endsWith('.json'));
  if (own.length > MAX_FILES) return MANY;
  const files = await Promise.all(own.map((name) => ownFile(file, name)));
  if (files.includes(null)) return UNREAD;
  const ours = await Promise.all(files.map((f) => f !== null && isOurs(f)));
  return files.filter((f, i): f is string => f !== null && !ours[i]);
}

/** Everything a Vite config is made of, from its own file on, as far as it can be told to leave a sheet out. */
async function readConfig(file: string): Promise<ConfigRead> {
  const files = new Set([file]);
  let code = '';
  // A set goes on to what is added to it on the way.
  for (const one of files) {
    const text = await read(one);
    if (text === null) return { why: UNREAD, code };
    const source = new SourceCode(text);
    const more = await followed(one, source);
    const why = whyFile(text, source) ?? (typeof more === 'string' ? more : null);
    if (why) return { why, code };
    for (const next of more) files.add(next);
    if (files.size > MAX_FILES) return { why: MANY, code };
    code += source.code;
  }
  return { why: null, code };
}

const isTable = (v: Lit): v is { [key: string]: Lit } => typeof v === 'object' && !Array.isArray(v);

/** The address the app is served under, from the config's own text. */
function baseIn(text: string, code: string): SheetPlace {
  const at = exportedObjectAt(text) ?? returnedObjectAt(text);
  const config = at === null ? null : readLiteralAt(text, at);
  const known = config && isTable(config) ? config : null;
  // One that is worked out may set either.
  if ((!known || isPartial(known)) && /\b(?:base|root)\s*[:,}]/.test(code)) return { why: unsure('its base or root') };
  if (known?.root !== undefined) return { why: unsure('its root is another folder') };
  const base = devBase(known?.base);
  return base === null ? { why: unsure('its base is worked out') } : { base };
}

/** createRoot, which the page draws with, came with React 18. */
const isOldReact = (version: string | undefined): boolean => version !== undefined && Number.parseInt(version, 10) < 18;

async function placeIn(root: string): Promise<SheetPlace> {
  const pkg = await readJson(path.join(root, 'package.json'));
  const deps = { ...asRecord(pkg?.dependencies), ...asRecord(pkg?.devDependencies) };
  const config = await firstExisting(root, VITE_CONFIGS);
  if (!config || !('react' in deps && 'react-dom' in deps) || !(await loadsEachModule(root))) return { why: null };
  if (isOldReact((await detectVersions(root, deps)).react?.version)) return { why: null };
  const file = path.join(root, config);
  const { why, code } = await readConfig(file);
  if (why) return { why };
  const script = await new BuildScripts(root, pkg?.scripts).whichMayTake();
  if (script !== null) return { why: unsure(`its script "${script}" isn’t Vite’s build alone`) };
  const text = (await read(file)) ?? '';
  return goThrough(config, 'base', text, () => baseIn(text, code), { why: UNREAD });
}

export const sheetPlace = (root: string): Promise<SheetPlace> =>
  // A text too tangled to be read says nothing for certain.
  placeIn(root).catch(() => ({ why: UNREAD }));
