// The one place in the project's source that is certainly a selected element's: the one its page's source mark names,
// once the file agrees, or the one with its classes, when its own text is there too (SPEC.md "The component label").

import path from 'node:path';
import type { ElementAsked, UnknownWhy } from '../../src/shared/components.ts';
import type { SourcePlace } from '../../src/shared/sourcePlace.ts';
import { choose, type Wanted, wantedOf } from '../direct/candidates.ts';
import { classLiterals, lineOf } from '../direct/classLiterals.ts';
import { placesIn } from '../direct/sourceSearch.ts';
import { isCommented, ownTag, tagRound } from '../direct/tags.ts';
import { readOwnFile } from '../ownFile.ts';
import { MAX_CODE } from './sourceCode.ts';

/** The most classes an element is searched by, and the longest list read at all. */
const MAX_CLASSES = 60;
const MAX_CLASS_TEXT = 4000;
/** The lists looked at for the one on a tag: those of what its other attributes hold come first. */
const MAX_LISTS = 20;

export type Place = { file: string; line: number } | { why: UnknownWhy };

const classesOf = (el: ElementAsked): string[] => [...new Set(el.classes.split(/\s+/).filter(Boolean))];

/** The classes written out on the tag that opens at `at`, or null when they aren't. */
function listOn(text: string, at: number): string[] | null {
  const lists = classLiterals(text)
    .filter((l) => l.at > at)
    .slice(0, MAX_LISTS);
  const own = lists.find((l) => tagRound(text, l.at)?.start === at);
  return own ? own.classes.map((c) => c.name) : null;
}

/** Where a line and column are in a text, or null when it has no such place. */
function offsetOf(text: string, { line, column }: SourcePlace): number | null {
  const starts = [0, ...Array.from(text.matchAll(/\r\n|\r|\n/g), (m) => m.index + m[0].length)];
  const at = (starts[line - 1] ?? text.length) + column - 1;
  return at < (starts[line] ?? text.length) ? at : null;
}

/**
 * The place a page's mark names. A mark can be older than the file (a page not yet reloaded, a last-seen snapshot, an
 * edit whose file changed since), so the file must have the element's tag there, and no class the element hasn't.
 */
export async function markedPlace(root: string, el: ElementAsked, place: SourcePlace): Promise<Place> {
  const text = await readOwnFile(root, path.join(root, place.file), MAX_CODE).catch(() => null);
  const at = text === null ? null : offsetOf(text, place);
  if (text === null || at === null) return { why: 'stale' };
  const tag = /^<([A-Za-z][\w.-]*)(?=[\s/>])/.exec(text.slice(at, at + 200))?.[1];
  if (!tag || tag.toLowerCase() !== ownTag(el.html)) return { why: 'stale' };
  const classes = classesOf(el);
  const fits = (listOn(text, at) ?? []).every((name) => classes.includes(name));
  return fits ? { file: place.file, line: place.line } : { why: 'stale' };
}

type Search = Awaited<ReturnType<typeof placesIn>>;

/** The place a search is certain of. A list with an element's classes says where that list is, not whose it is. */
function certain(root: string, { found, incomplete }: Search, wanted: Wanted): Place {
  const { sole, conditional, count } = choose(found, wanted);
  if (incomplete) return { why: 'incomplete' };
  if (conditional || (!sole && count > 1)) return { why: 'several' };
  if (!sole) return { why: 'notFound' };
  const { file, lists, candidate } = sole;
  // On any other tag it is another element's: a component's own tag (`Card`, `motion.div`) renders what it likes.
  const isIts = candidate.tag === wanted.tag && ['list', 'helper'].includes(candidate.kind);
  if (!isIts || file.base !== root || isCommented(lists.text, candidate.start)) return { why: 'notFound' };
  if (wanted.phrase === null || !lists.saysPhrase(candidate, wanted.phrase)) return { why: 'onlyClasses' };
  if (found.some((f) => f !== sole && f.lists.worksOut(f.candidate, wanted))) return { why: 'several' };
  return { file: file.rel, line: lineOf(lists.text, candidate.start) };
}

/** The place an element's classes and text are, when it can be only one. */
export async function searchedPlace(root: string, el: ElementAsked): Promise<Place> {
  const classes = classesOf(el);
  if (!classes.length) return { why: 'noSource' };
  if (classes.length > MAX_CLASSES || el.classes.length > MAX_CLASS_TEXT) return { why: 'incomplete' };
  // Every class is looked for: a condition or a helper that gives any of them makes the place uncertain.
  const wanted = wantedOf({ ...el, source: null }, classes);
  // Without a text that tells it apart nothing could make a place certain, so the project isn't read for it.
  if (wanted.phrase === null) return { why: 'onlyClasses' };
  return certain(root, await placesIn(root, wanted), wanted);
}
