// Whether a project's own build scripts are known to leave a hidden folder of it out (SPEC.md "The component sheet"):
// Vite's build, with TypeScript where no config of its names the folder, and what only looks at the source or removes
// something. Anything else a script runs may copy or bundle what it likes, so it isn't known. The scripts are read as
// text and never run.

import path from 'node:path';
import { SHEET_FOLDER } from '../../src/shared/componentSheet.ts';
import { asRecord } from '../detect/files.ts';
import { readProjectFile } from '../ownFile.ts';
import { goThrough } from '../readBudget.ts';
import { namesFolder } from './sheetGlobs.ts';

const MAX_TSCONFIG = 64 * 1024;
const MAX_TSCONFIGS = 20;
/** How many scripts are followed in all: each may run the others many times over. */
const MAX_FOLLOWED = 200;
/** How far one script is followed into the others it runs. */
const MAX_DEPTH = 5;

/** What a tool's options take: a value, one of a few words or none, or nothing. */
type Options = Record<string, 'value' | 'maybe' | 'none'>;

const VITE: Options = {
  '--outDir': 'value',
  '--assetsDir': 'value',
  '--assetsInlineLimit': 'value',
  '--base': 'value',
  '--mode': 'value',
  '-m': 'value',
  '--logLevel': 'value',
  '-l': 'value',
  '--target': 'value',
  '--sourcemap': 'maybe',
  '--minify': 'maybe',
  '--manifest': 'maybe',
  '--emptyOutDir': 'none',
  '--clearScreen': 'none',
  '--force': 'none',
};
const TSC: Options = {
  '-p': 'value',
  '--project': 'value',
  '-b': 'none',
  '--build': 'none',
  '--noEmit': 'maybe',
  '--force': 'none',
  '--pretty': 'maybe',
  '--incremental': 'maybe',
  '--skipLibCheck': 'maybe',
  '--emitDeclarationOnly': 'maybe',
  '--declaration': 'maybe',
  '--outDir': 'value',
};
/** Commands that can't copy the project anywhere, whatever they are given: linters and formatters, and removing. */
const HARMLESS = /^(?:(?:eslint|oxlint|stylelint|prettier|rm|rimraf)(?: |$)|biome (?:check|lint|format|ci)(?: |$))/;
const FEW = /^(?:true|false|inline|hidden|esbuild|terser|oxc)$/;

interface Said {
  given: Map<string, string>;
  rest: string[];
}

/** One option with what it was given; null for one not known here. */
function optionAt(words: string[], i: number, known: Options) {
  const [name, said] = words[i].split(/=(.*)/s);
  const takes = Object.hasOwn(known, name) ? known[name] : null;
  if (!takes) return null;
  if (said !== undefined) return { name, value: said, used: 1 };
  const next = words[i + 1] ?? '';
  const takesNext = takes === 'value' || (takes === 'maybe' && FEW.test(next));
  return takesNext ? { name, value: next, used: 2 } : { name, value: '', used: 1 };
}

/** What is said with each option, and the words that are no option's; null where one isn't known here. */
function optionsIn(words: string[], known: Options): Said | null {
  const said: Said = { given: new Map(), rest: [] };
  let i = 0;
  while (i < words.length) {
    if (!words[i].startsWith('-')) {
      said.rest.push(words[i++]);
      continue;
    }
    const option = optionAt(words, i, known);
    if (!option) return null;
    said.given.set(option.name, option.value);
    i += option.used;
  }
  return said;
}

const isViteBuild = (words: string[]): boolean => optionsIn(words, VITE)?.rest.length === 0;

/** A config's text without its comments, which may name anything. A pattern in a string may look like one. */
const withoutComments = (text: string): string =>
  text.replace(/"(?:[^"\\\n]|\\.)*"?|\/\/[^\n]*|\/\*[\s\S]*?(?:\*\/|$)/g, (m) => (m.startsWith('"') ? m : ' '));

/** What `extends` says: one config, or a list of them. */
const EXTENDS = /"extends"\s{0,40}:\s{0,40}("[^"\n]*"|\[[^\]]*\]?)/g;

const record = (text: string, name: string): string =>
  new RegExp(String.raw`"${name}"\s{0,40}:\s{0,40}\[([^\]]*)\]?`).exec(text)?.[1] ?? '';

/** The configs a TypeScript config takes in: those it extends, and those it only references. */
function configsIn(file: string, text: string): string[] {
  const dir = path.dirname(file);
  const parents = Array.from(text.matchAll(EXTENDS), (m) => m[1])
    .flatMap((written) => Array.from(written.matchAll(/"([^"\n]*)"/g), (m) => m[1]))
    .filter((to) => /^[./]/.test(to));
  const others = Array.from(record(text, 'references').matchAll(/"path"\s{0,40}:\s{0,40}"([^"\n]+)"/g), (m) => m[1]);
  return [
    ...parents.map((to) => path.resolve(dir, to.endsWith('.json') ? to : `${to}.json`)),
    ...others.map((to) => path.resolve(dir, to.endsWith('.json') ? to : path.join(to, 'tsconfig.json'))),
  ];
}

/** The configs one takes in, or null where it names a folder that may be the sheet's. */
function takenIn(file: string, written: string): string[] | null {
  const text = withoutComments(written);
  const strings = Array.from(text.matchAll(/"([^"\n]*)"/g), (m) => m[1]);
  return strings.some(namesFolder) ? null : configsIn(file, text);
}

/** Whether every config TypeScript would read could be read, and none names a hidden folder that may be the sheet's. */
async function leavesOut(root: string, configs: string[]): Promise<boolean> {
  const files = new Set(
    configs.map((name) => path.resolve(root, name.endsWith('.json') ? name : `${name}/tsconfig.json`)),
  );
  // A set goes on to what is added to it on the way.
  for (const file of files) {
    if (files.size > MAX_TSCONFIGS) return false;
    const written = await readProjectFile(file, MAX_TSCONFIG).catch(() => null);
    // A letter written as its number may be any.
    if (written === null || written.includes('\\u')) return false;
    const more = goThrough(path.relative(root, file), 'tsconfig', written, (text) => takenIn(file, text), null);
    if (!more) return false;
    for (const next of more) files.add(next);
  }
  return true;
}

async function isQuietTsc(root: string, words: string[]): Promise<boolean> {
  const options = optionsIn(words, TSC);
  if (!options) return false;
  const { given, rest } = options;
  const builds = given.has('-b') || given.has('--build');
  // Without --build, what follows is files to compile.
  if (rest.length && !builds) return false;
  const named = given.get('-p') ?? given.get('--project');
  return leavesOut(root, named ? [named] : rest.length ? rest : ['tsconfig.json']);
}

/** The other script a command runs (`npm run build:app`), or null. */
const scriptRun = (words: string[]): string | null =>
  /^(?:npm|pnpm|yarn|bun)$/.test(words[0]) && words[1] === 'run' && words.length === 3 ? words[2] : null;

export class BuildScripts {
  private readonly scripts: Record<string, unknown>;
  private followed = 0;

  constructor(
    private readonly root: string,
    scripts: unknown,
  ) {
    this.scripts = asRecord(scripts);
  }

  private textOf(name: string): string | null {
    const text = Object.hasOwn(this.scripts, name) ? this.scripts[name] : null;
    return typeof text === 'string' ? text : null;
  }

  /** A script with those npm runs before and after it. */
  private async isKnown(name: string, depth = 0): Promise<boolean> {
    if (this.textOf(name) === null || depth > MAX_DEPTH || ++this.followed > MAX_FOLLOWED) return false;
    for (const one of [`pre${name}`, name, `post${name}`]) {
      const text = this.textOf(one);
      if (text !== null && !(await this.isQuiet(text, depth))) return false;
    }
    return true;
  }

  private async isQuiet(text: string, depth: number): Promise<boolean> {
    // Only commands one after the other, with nothing the shell would work out.
    if (/[|;`$<>\\\n]|(?<!&)&(?!&)/.test(text)) return false;
    for (const step of text.split('&&')) {
      if (!(await this.isKnownStep(step, depth))) return false;
    }
    return true;
  }

  private async isKnownStep(step: string, depth: number): Promise<boolean> {
    const plain = step.trim().replace(/^(?:cross-env\s+)?(?:[A-Za-z_]\w*=\S*\s+)*/, '');
    const words = plain.replace(/^(?:npx|bunx|pnpm\s+exec|yarn\s+exec)\s+/, '').split(/\s+/);
    if (HARMLESS.test(words.join(' '))) return true;
    if (/[()*?"']/.test(plain)) return false;
    if (words[0] === 'vite' && words[1] === 'build') return isViteBuild(words.slice(2));
    if (words[0] === 'tsc') return isQuietTsc(this.root, words.slice(1));
    const other = scriptRun(words);
    return other !== null && this.isKnown(other, depth + 1);
  }

  /** The script that may take the folder into what is built, or null when none may. */
  async whichMayTake(): Promise<string | null> {
    const names = Object.keys(this.scripts);
    const named = names.find((name) => this.textOf(name)?.includes(SHEET_FOLDER));
    if (named !== undefined) return named;
    for (const name of names) {
      const isBuild = name === 'build' || /\bvite\s+build\b/.test(this.textOf(name) ?? '');
      if (isBuild && !(await this.isKnown(name))) return name;
    }
    return null;
  }
}
