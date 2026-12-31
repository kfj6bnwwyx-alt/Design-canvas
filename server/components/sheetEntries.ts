// What a component sheet's script has, read as text: the examples in its CELLS, and the project's files it takes in
// (SPEC.md "The component sheet"). Claude wrote it from the canvas's own (server/claude/sheetPage.ts), which has each
// entry start with its name, component and page.

import path from 'node:path';
import { SHEET_FOLDER } from '../../src/shared/componentSheet.ts';
import { firstExisting } from '../detect/files.ts';
import { SourceCode } from './sourceCode.ts';

export interface SheetEntry {
  name: string;
  component: string;
  page: string;
  /** The file it is drawn from, from the project's root; null where that can't be told. */
  file: string | null;
  unread: boolean;
}

/** A string as it is written, with at most this much in it. */
const quoted = (mark: string, no = '') => String.raw`${mark}(?:[^${mark}\\${no}]|\\.){0,1200}${mark}`;
const Q = `(${quoted('"', '\\n')}|${quoted("'", '\\n')}|${quoted('\u0060', '$')})`;
const key = (name: string) => String.raw`["']?${name}["']?\s{0,20}:\s{0,20}`;
const STARTS = new RegExp(
  String.raw`\{\s{0,40}${key('name')}${Q}\s{0,20},\s{0,40}${key('component')}${Q}\s{0,20},\s{0,40}${key('page')}${Q}`,
  'g',
);
const LOADS = new RegExp(String.raw`\bimport\s{0,20}\(\s{0,40}${Q}`, 'g');
/** In code with its strings blanked: an import that starts a line, or one as it runs. Words in markup are neither. */
const TAKES = /(?:(?:^|\n) ?(?:import\s?|(?:import|export)\b[^"'`;=]{0,2000}?\bfrom\s?)|\bimport\s?\(\s?)(?=["'`])/g;

/** The script as code; null for one too tangled to be read so. */
function codeIn(script: string): SourceCode | null {
  try {
    return new SourceCode(script);
  } catch {
    return null;
  }
}

const said = (quoted: string): string => {
  const text = quoted.slice(1, -1);
  try {
    return JSON.parse(
      `"${text
        .replace(/\\'/g, "'")
        .replace(/\\`/g, '`')
        .replace(/(?<!\\)"/g, '\\"')}"`,
    );
  } catch {
    return text;
  }
};

/** The project's file a specifier in the script names, or null for a package or what is outside the project. */
function fileOf(specifier: string): string | null {
  const plain = specifier.replace(/[?#].*$/s, '');
  if (plain.startsWith('/')) return plain.slice(1);
  if (!plain.startsWith('.')) return null;
  const file = path.posix.join(SHEET_FOLDER, plain);
  return file.startsWith('..') ? null : file;
}

export function entriesIn(script: string): SheetEntry[] {
  const source = codeIn(script);
  // What is in a comment is nowhere in the code.
  const live = source && new Set(Array.from(source.code.matchAll(/\{|\bimport\b/g), (m) => source.inFile(m.index)));
  const isLive = (at: number) => !live || live.has(at);
  const starts = [...script.matchAll(STARTS)].filter((m) => isLive(m.index));
  return starts.map((m, i) => {
    const from = m.index + m[0].length;
    const rest = script.slice(from, starts[i + 1]?.index);
    const loads = [...rest.matchAll(LOADS)].find((one) => isLive(from + one.index)) ?? null;
    // What comes after is how it is drawn, whose props may be called anything.
    const marks = rest.slice(0, loads?.index ?? 0);
    return {
      name: said(m[1]),
      component: said(m[2]),
      page: said(m[3]),
      file: loads && fileOf(said(loads[1])),
      unread: new RegExp(`${key('unread')}true`).test(marks),
    };
  });
}

const ENDINGS = ['', '.tsx', '.ts', '.jsx', '.js', '/index.tsx', '/index.ts', '/index.jsx', '/index.js'];

/** Whether an entry's file, with or without its ending, is this one. */
export const isFrom = (entry: SheetEntry, file: string): boolean =>
  entry.file !== null && ENDINGS.some((ending) => entry.file + ending === file);

/** The files of the project the script takes in that aren't there: with one gone, Vite serves none of it. */
export async function goneFrom(root: string, script: string): Promise<string[]> {
  const source = codeIn(script);
  const taken = source
    ? Array.from(source.code.matchAll(TAKES), (m) => fileOf(source.string(m.index + m[0].length)))
    : [];
  const named = new Set(taken.filter((f) => f !== null));
  const there = await Promise.all(
    [...named].map((file) =>
      firstExisting(
        root,
        [file, `public/${file}`].flatMap((f) => ENDINGS.map((ending) => f + ending)),
      ),
    ),
  );
  return [...named].filter((_, i) => there[i] === null);
}
