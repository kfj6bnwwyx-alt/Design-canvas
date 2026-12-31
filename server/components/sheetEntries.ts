// What a component sheet's script has, read as text: the examples in its CELLS, and the project's files it takes in
// (SPEC.md "The component sheet"). Claude wrote it from the canvas's own (server/claude/sheetPage.ts), which has each
// entry start with its name, component and page.

import path from 'node:path';
import { SHEET_FOLDER } from '../../src/shared/componentSheet.ts';
import { firstExisting } from '../detect/files.ts';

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
const LOADS = new RegExp(String.raw`\bimport\s{0,20}\(\s{0,40}${Q}`);
const TAKES = new RegExp(String.raw`\b(?:from|import)\s{0,20}\(?\s{0,40}${Q}`, 'g');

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
  const starts = [...script.matchAll(STARTS)];
  return starts.map((m, i) => {
    const rest = script.slice(m.index + m[0].length, starts[i + 1]?.index);
    const loads = LOADS.exec(rest);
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
  const named = new Set(Array.from(script.matchAll(TAKES), (m) => fileOf(said(m[1]))).filter((f) => f !== null));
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
