// The patterns of a `.gitignore`, matched a piece at a time: every place each piece may end is kept, so none is gone back
// over. As a regular expression, four `**` over a long path take minutes.

import { spend } from '../readBudget.ts';

/** The pieces of a pattern: a star of some kind, or text in which `?` is any character but a slash. */
export const globPieces = (glob: string): string[] => glob.split(/(\*\*\/|\*\*|\*)/).filter(Boolean);

function isAt(path: string, at: number, text: string): boolean {
  spend();
  if (at + text.length > path.length) return false;
  for (let i = 0; i < text.length; i++) {
    const c = path[at + i];
    if (text[i] === '?' ? c === '/' : text[i] !== c) {
      spend(i);
      return false;
    }
  }
  spend(text.length);
  return true;
}

/** What keeping a place costs of the matching's share. */
const PER_PLACE = 4;

const numbers = (from: number, to: number): number[] => Array.from({ length: to - from + 1 }, (_, i) => from + i);

/** Where each name after a place starts. */
function namesFrom(path: string, from: number): number[] {
  const starts: number[] = [];
  for (let at = path.indexOf('/', from); at >= 0; at = path.indexOf('/', at + 1)) starts.push(at + 1);
  return starts;
}

/** `*`: from each place, on to the end of the name it is in. */
function pastName(path: string, from: number[]): number[] {
  const to = new Set<number>();
  for (const start of from) {
    for (let at = start; !to.has(at); at++) {
      to.add(at);
      if (at === path.length || path[at] === '/') break;
    }
  }
  return [...to].sort((a, b) => a - b);
}

/** Where a piece may end that starts at one of these places, which are in order, as those given back are. */
function past(path: string, piece: string, from: number[]): number[] {
  if (piece === '*') return pastName(path, from);
  if (piece === '**') return numbers(from[0], path.length);
  if (piece === '**/') {
    spend(path.length);
    return [...new Set([...from, ...namesFrom(path, from[0])])].sort((a, b) => a - b);
  }
  return from.filter((at) => isAt(path, at, piece)).map((at) => at + piece.length);
}

/** Where a pattern that may start at any name can: only `**` goes on into another, so without one that is the last name. */
const startsOf = (pieces: string[], path: string): number[] =>
  pieces.some((piece) => piece.startsWith('**')) ? [0, ...namesFrom(path, 0)] : [path.lastIndexOf('/') + 1];

/** Whether a path can end as the last piece says, for a plain one. */
const endsAs = (path: string, piece: string): boolean => /[*?]/.test(piece) || path.endsWith(piece);

/** Whether a path is what the pieces say, from its start or, `anywhere`, from any of its names. */
export function globMatches(pieces: string[], path: string, anywhere: boolean): boolean {
  // Most paths are told by their end.
  const last = pieces.at(-1) ?? '';
  spend(1 + (last.length >> 2));
  if (!endsAs(path, last)) return false;
  let ends = anywhere ? startsOf(pieces, path) : [0];
  spend(ends.length * PER_PLACE);
  for (const piece of pieces) {
    if (!ends.length) return false;
    ends = past(path, piece, ends);
    spend(ends.length * PER_PLACE);
  }
  return ends.at(-1) === path.length;
}
