// Whether a file of the project takes the component sheet's folder in: by a pattern (`import.meta.glob`, an import or a
// `new URL` whose path is worked out, which Vite makes one of) or by its name. What a build finds that way it keeps, so
// the sheet would ship with the app. Vite's patterns pass by a hidden folder unless they are written to take one, so
// only those that are count. Read as text, and any doubt is a yes.

import { SHEET_FOLDER } from '../../src/shared/componentSheet.ts';
import { unitEnd } from '../detect/jsLiteral.ts';
import { SourceCode } from './sourceCode.ts';

/** A call Vite finds files by. One whose path is written out in full names one file, and is passed over. */
const CALL = /\bimport\s?\.\s?meta\s?\.\s?glob\w*|\bimport\s?(?=\()(?!\(\s*(["'])\s*\1\s*\))|\bnew\s+URL\b/g;
/** The most calls looked at in one file. */
const MAX_CALLS = 200;
/** The most text of a call looked at. */
const MAX_CALL = 20_000;

const NAME = SHEET_FOLDER.slice(1);

/**
 * Whether a pattern is written to take in a hidden folder that may be the sheet's: a part of its path starts with a dot,
 * then as much of the folder's name as it says before anything that may be more.
 */
export function namesFolder(pattern: string): boolean {
  if (pattern.includes(SHEET_FOLDER)) return true;
  for (const m of pattern.matchAll(/(?:^|[/{,(|!])\.([\w-]*)([*?[{(+@!]?)/g)) {
    const [, said, more] = m;
    if (more && NAME.startsWith(said)) return true;
  }
  return false;
}

/** The patterns a call may stand for: its strings, with whatever is worked out between them as a star. */
function patternIn(source: SourceCode, from: number, to: number): string {
  return source
    .written(from, to)
    .slice(0, MAX_CALL)
    .replace(/\$\{[^}]*\}/g, '*')
    .replace(/(["'`])\s*\+\s*[^"'`]*(?=["'`]|$)/g, '*')
    .replace(/["'`\s]+/g, '/');
}

function callsTake(text: string): boolean {
  const source = new SourceCode(text);
  let calls = 0;
  for (const m of source.code.matchAll(CALL)) {
    if (++calls > MAX_CALLS) return true;
    const open = source.code.indexOf('(', m.index);
    if (open < 0) return true;
    const to = unitEnd(source.code, open);
    // `exhaustive` has a pattern take hidden folders too.
    if (/\bexhaustive\b/.test(source.code.slice(open, to)) || to - open > MAX_CALL) return true;
    if (namesFolder(patternIn(source, open + 1, to - 1))) return true;
  }
  return false;
}

export function takesSheet(text: string): boolean {
  if (text.includes(SHEET_FOLDER)) return true;
  if (!/\.\s?glob|\bimport\s*\(|\bnew\s+URL\b/.test(text)) return false;
  try {
    return callsTake(text);
  } catch {
    // Too tangled to be read.
    return true;
  }
}
