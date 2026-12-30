// Whether a file of the project takes the component sheet's script in by a pattern (`import.meta.glob('./**/*.tsx')`):
// what a build finds that way it keeps, so the sheet would ship with the app. Read as text, and any doubt is a yes.

import path from 'node:path';
import { SHEET_SCRIPT } from '../../src/shared/componentSheet.ts';
import { unitEnd } from '../detect/jsLiteral.ts';
import { splitTop } from './codeSpans.ts';
import { SourceCode } from './sourceCode.ts';

const CALL = /\bimport\s?\.\s?meta\s?\.\s?glob\w*/g;
/** The most calls looked at in one file. */
const MAX_CALLS = 50;

/** Whether what follows a pattern's last star can be how the script's path ends. */
function mayEnd(tail: string): boolean {
  const endings = /^\.\{([\w,]+)\}$/.exec(tail);
  if (endings) return endings[1].split(',').some((ending) => SHEET_SCRIPT.endsWith(`.${ending}`));
  return /[?[{(]/.test(tail) || SHEET_SCRIPT.endsWith(tail);
}

/** Whether a pattern written in `file` may name the script. One that starts with an alias may start anywhere. */
function mayName(file: string, pattern: string): boolean {
  if (pattern.startsWith('!')) return false;
  const isAlias = !/^[./*]/.test(pattern);
  const from = pattern.startsWith('.')
    ? path.posix.join(path.posix.dirname(file), pattern)
    : pattern.replace(/^\//, '');
  const star = from.search(/[*?[{(]/);
  if (star < 0) return isAlias ? path.posix.basename(from).startsWith('canvas-sheet') : from === SHEET_SCRIPT;
  return (isAlias || SHEET_SCRIPT.startsWith(from.slice(0, star))) && mayEnd(from.slice(from.lastIndexOf('*') + 1));
}

/** The patterns of a call whose brackets open at `open`, or null when they aren't all written out. */
function patternsAt(source: SourceCode, open: number): string[] | null {
  const { code } = source;
  const first = splitTop(code, [open + 1, unitEnd(code, open) - 1], ',').at(0);
  if (!first) return null;
  const said = code.slice(...first);
  // With its strings blanked, a list of them has nothing but quotes, commas and brackets.
  if (/[^\s"'`,[\]]/.test(said)) return null;
  const strings = Array.from(said.matchAll(/(["'`])\s*\1/g), (m) => source.string(first[0] + m.index));
  return strings.length && !strings.some((s) => s.includes('${')) ? strings : null;
}

export function takesSheet(file: string, text: string): boolean {
  if (!text.includes('.glob')) return false;
  const source = new SourceCode(text);
  const calls = [...source.code.matchAll(CALL)];
  if (calls.length > MAX_CALLS) return true;
  return calls.some((m) => {
    const open = source.code.indexOf('(', m.index);
    const patterns = open < 0 ? null : patternsAt(source, open);
    return !patterns || patterns.some((pattern) => mayName(file, pattern));
  });
}
