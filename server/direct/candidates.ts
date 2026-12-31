// The places in one file's text that may be what gives an element its classes, and which of all of them it is (SPEC.md
// section 6b): the rules a search goes by before the plan looks at the one place. Pure.

import { sameUtility } from '../../src/shared/directSwap.ts';
import { parseSourcePlace, positionsIn, type SourcePlace } from '../../src/shared/sourcePlace.ts';
import { NO_METER } from '../readBudget.ts';
import {
  type ClassLiteral,
  classLiterals,
  decoded,
  MAX_LIST,
  type PlacedClass,
  placeOf,
  sameClasses,
  stringsOf,
} from './classLiterals.ts';
import { type ClassCall, classCalls } from './helperCalls.ts';
import { isPhrase, startsWithText } from './ownText.ts';
import { contentStart, fitsTag, ownTag, tagRound } from './tags.ts';

/** What is looked for: an element, and the classes to take out of its list. */
export interface Wanted {
  classes: string[];
  from: string[];
  /** The element's tag, null when it isn't known. */
  tag: string | null;
  /** Its text, when that can tell one place from another. */
  phrase: string | null;
  /** Where the page says it is written: only ever to tell lists apart that were found without it (`byPlace`). */
  written: SourcePlace | null;
}

export function wantedOf(
  element: { classes: string; html: string; text: string; source?: string | null },
  from: string[],
): Wanted {
  const text = element.text.replace(/\s+/g, ' ').trim();
  return {
    classes: element.classes.split(/\s+/).filter(Boolean),
    from,
    tag: ownTag(element.html),
    // One with something private in it is in blocks, which the source doesn't say.
    phrase: isPhrase(text) && !text.includes('█') ? text : null,
    written: parseSourcePlace(element.source),
  };
}

/**
 * What a place is. `list`: an attribute with all the element's classes. `helper`: a string always given to a helper
 * (`cn('p-4 flex', className)`), with some of them. `string`: any other with them all. `part`: any other with some, one
 * of those looked for among them. `conditional`: where one of those is given by a condition, or worked out.
 */
export type PlaceKind = 'list' | 'helper' | 'string' | 'part' | 'conditional';

export interface Candidate {
  kind: PlaceKind;
  /** Where the list starts, inside its quote. */
  start: number;
  /** The classes and where they are, for a kind that is written to. */
  classes: PlacedClass[] | null;
  /** The tag it is on; undefined for a helper's string that is on none, which any element may be given. */
  tag: string | null | undefined;
}

const names = (classes: PlacedClass[]): string[] => classes.map((c) => c.name);

/** `p` of `px-4` and `m` of `-mt-2`, whose sides a helper takes to be the same as the whole. */
const spacing = (cls: string): string | null => /^(?:.*:)?-?([pm])[xytrblse]?-/.exec(cls)?.[1] ?? null;

/** Whether a helper that merges classes may have dropped `cls` for one the element has: `px-4` for `px-8` or `p-2`. */
const mayGiveWay = (cls: string, classes: string[]): boolean =>
  classes.some((c) => sameUtility(cls, c) || (spacing(cls) !== null && spacing(cls) === spacing(c)));

/** Whether a string given to a helper can be among what gave the element its classes. */
const mayBeGiven = (given: string[], classes: string[]): boolean =>
  given.every((cls) => classes.includes(cls) || mayGiveWay(cls, classes));

/** Whether what a call always gives, and the tag it is on, allow it to be the element's. */
function mayBeCall({ sure, tag }: ClassCall, wanted: Wanted): boolean {
  if (typeof tag === 'string' && !fitsTag(tag, wanted.tag)) return false;
  return sure.every((s) => mayBeGiven(names(s.classes), wanted.classes));
}

const escaped = (name: string): string => name.replace(/[.*+?^${}()|[\]\\/]/g, '\\$&');

/** A class as a word of its own, with what may stand on either side of it in a list, an object or a binding. */
const asWord = (name: string): RegExp => new RegExp(`(?<=[\\s"'\`{,])${escaped(name)}(?=[\\s"'\`:,}])`, 'g');

/** Where values are worked out in a string: whole, and cut off at either end of it. */
const VALUE = /\$?\{[^{}]*\}|<%.*?%>|<\?.*?\?>/gs;
const CUT_OFF = [/\$?\{[^}]*$/, /^[^{]*\}/, /<[%?][^%?]*$/, /^[^<]*[%?]>/];
/** Stands for one: what is up against it is no class of its own. */
const WORKED = '\0';

/** The classes a string has written out, whatever else is worked out in it. */
function writtenIn(string: string): string[] {
  let text = string;
  for (let before = ''; before !== text; ) {
    before = text;
    text = text.replace(VALUE, WORKED);
  }
  const words = CUT_OFF.reduce((t, cut) => t.replace(cut, WORKED), text).split(/\s+/);
  return words.filter((word) => word && !word.includes(WORKED)).map(decoded);
}

/** Where the quoted string round `at` starts whose classes pass, or null. */
function stringRound(text: string, at: number, passes: (classes: string[]) => boolean): number | null {
  const from = Math.max(0, at - MAX_LIST);
  const before = text.slice(from, at);
  const after = text.slice(at, at + MAX_LIST);
  for (const quote of ['"', "'", '`']) {
    const open = before.lastIndexOf(quote);
    const close = after.indexOf(quote);
    if (open < 0 || close < 0) continue;
    if (passes(writtenIn(before.slice(open + 1) + after.slice(0, close)))) return from + open + 1;
  }
  return null;
}

/** Stretches of a text in order, those that overlap as one. */
function joined(stretches: [number, number][]): [number, number][] {
  const out: [number, number][] = [];
  for (const [from, end] of stretches.sort((a, b) => a[0] - b[0])) {
    const last = out.at(-1);
    if (last && from <= last[1]) last[1] = Math.max(last[1], end);
    else out.push([from, end]);
  }
  return out;
}

/** Whether a place is in one of these stretches, which are in order. */
function isWithin(stretches: [number, number][], at: number): boolean {
  let [low, high] = [0, stretches.length];
  while (low < high) {
    const middle = (low + high) >> 1;
    if (stretches[middle][1] < at) low = middle + 1;
    else high = middle;
  }
  return low < stretches.length && stretches[low][0] <= at;
}

/** One file's text, with what is read of it once however many elements are looked for. */
export class SourceLists {
  readonly literals: ClassLiteral[];
  readonly calls: ClassCall[];
  private readonly literalAt: Map<number, ClassLiteral>;
  /** The call each string is always given to, by where the string starts. */
  private readonly callOf: Map<number, ClassCall>;
  /** The stretches of calls that aren't always given, in order and none in another. */
  private readonly unsure: [number, number][];

  /** `step` is called before each place looked at, and may throw to end it. */
  constructor(
    readonly text: string,
    private readonly step: () => void = NO_METER,
  ) {
    this.literals = classLiterals(text);
    this.calls = classCalls(text, step);
    this.literalAt = new Map(this.literals.map((l) => [l.start, l]));
    this.callOf = new Map(this.calls.flatMap((call) => call.sure.map((s) => [s.start, call] as const)));
    this.unsure = joined(this.calls.flatMap((c) => c.unsure));
  }

  /** The places that may give the element its classes. */
  candidates(wanted: Wanted): Candidate[] {
    const found = new Map<number, Candidate>();
    const add = (c: Candidate) => void (found.has(c.start) || found.set(c.start, c));
    for (const c of this.helped(wanted)) add(c);
    for (const c of this.conditional(wanted)) add(c);
    for (const c of this.whole(wanted)) add(c);
    for (const c of this.parts(wanted)) add(c);
    return [...found.values()];
  }

  /** Strings a helper is always given. One with a class the element lacks may have had it merged away: it only may be. */
  private helped(wanted: Wanted): Candidate[] {
    return this.calls
      .filter(({ tag }) => typeof tag !== 'string' || fitsTag(tag, wanted.tag))
      .flatMap(({ sure, tag }) => sure.map(({ start, classes }) => ({ start, classes, tag })))
      .filter(({ classes }) => wanted.from.some((from) => names(classes).includes(from)))
      .filter(({ classes }) => mayBeGiven(names(classes), wanted.classes))
      .map((s) => {
        const kind = names(s.classes).every((c) => wanted.classes.includes(c)) ? 'helper' : 'part';
        return { ...s, kind };
      });
  }

  /** Where a condition gives one of the classes looked for: a string, or a name with no quotes (`{ rounded: on }`). */
  private conditional(wanted: Wanted): Candidate[] {
    const found = this.bound(wanted);
    for (const call of this.calls.filter((c) => c.unsure.length && mayBeCall(c, wanted))) {
      const starts = call.unsure.flatMap((stretch) =>
        wanted.from.flatMap((name) => this.unsureOf(name, stretch, wanted)),
      );
      found.push(...starts.map((start) => ({ start, tag: call.tag })));
    }
    return found.map(({ start, tag }) => ({ kind: 'conditional', start, classes: null, tag }));
  }

  /** Where a class is in a stretch of a call that isn't always given, in a string that may be the element's or in none. */
  private unsureOf(name: string, [from, end]: [number, number], { classes }: Wanted): number[] {
    const passes = (given: string[]) => given.includes(name) && mayBeGiven(given, classes);
    // With what is on either side, which is what a word ends at.
    return [...this.text.slice(from - 1, end + 1).matchAll(asWord(name))]
      .map((m) => from - 1 + m.index)
      .flatMap((at) => {
        this.step();
        return stringRound(this.text, at, passes) ?? (this.isQuoted(at, from) ? [] : at);
      });
  }

  /** Whether a place is in a string that starts after `from`. */
  private isQuoted(at: number, from: number): boolean {
    const before = this.text.slice(from, at);
    return ['"', "'", '`'].some((quote) => before.split(quote).length % 2 === 0);
  }

  /** `class:p-4={on}` and `[class.p-4]="on"`. */
  private bound(wanted: Wanted): Pick<Candidate, 'start' | 'tag'>[] {
    const names = wanted.from.map(escaped).join('|');
    const binding = new RegExp(`(?<=\\s)(?:class:(?:${names})(?=[\\s=/>])|\\[class\\.(?:${names})\\])`, 'g');
    return [...this.text.matchAll(binding)]
      .map((m) => ({ start: m.index, tag: this.tagAt(m.index) }))
      .filter(({ tag }) => tag !== null && fitsTag(tag, wanted.tag));
  }

  private tagAt(at: number): string | null {
    this.step();
    return tagRound(this.text, at)?.name ?? null;
  }

  private tagOf(literal: ClassLiteral): string | null {
    this.step();
    return placeOf(this.text, literal).tag;
  }

  /** Strings with exactly the element's classes, an attribute's value or any other. */
  private whole({ classes, from }: Wanted): Candidate[] {
    const starts = new Set(stringsOf(this.text, classes, from[0], this.step));
    for (const l of this.literals) if (sameClasses(names(l.classes), classes)) starts.add(l.start);
    return [...starts].map((start) => {
      const literal = this.literalAt.get(start);
      if (!literal) return { kind: 'string', start, classes: null, tag: null };
      return { kind: 'list', start, classes: literal.classes, tag: this.tagOf(literal) };
    });
  }

  /** Whether a string is in a call that was read, so that what it may be was said already. */
  private isJudged(start: number): boolean {
    return this.callOf.has(start) || isWithin(this.unsure, start);
  }

  /** Any other string with some of the element's classes, one of those looked for among them. */
  private parts(wanted: Wanted): Candidate[] {
    const starts = new Set<number>();
    for (const name of wanted.from) {
      const passes = (some: string[]) => some.includes(name) && some.every((c) => wanted.classes.includes(c));
      for (const m of this.text.matchAll(asWord(name))) {
        this.step();
        const start = stringRound(this.text, m.index, passes);
        if (start !== null && !this.isJudged(start)) starts.add(start);
      }
    }
    return [...starts]
      .map((start): Candidate => {
        const literal = this.literalAt.get(start);
        return { kind: 'part', start, classes: null, tag: literal && this.tagOf(literal) };
      })
      .filter(({ tag }) => typeof tag !== 'string' || fitsTag(tag, wanted.tag));
  }

  /** Whether the tag a place is on holds the element's text first; null when that can't be told. */
  saysPhrase({ start, tag }: Candidate, phrase: string): boolean | null {
    this.step();
    const open = tag ? tagRound(this.text, this.attributeAt(start)) : null;
    const from = open && contentStart(this.text, open.end);
    return from ? startsWithText(this.text, from, phrase) : false;
  }

  /**
   * Whether an element like the one looked for may get some of its classes from a place that works them out: from a
   * helper or a named list, which any tag may be given, or from what is worked out on a tag like its own.
   */
  worksOut({ kind, start, tag }: Candidate, wanted: Wanted): boolean {
    this.step();
    if (kind === 'string' || kind === 'helper' || this.isJudged(start)) return true;
    if (kind !== 'part' || typeof tag === 'string') return false;
    const before = this.text.slice(Math.max(0, start - 80), start);
    const attribute = /[\w:.@[\]-]+\s*=\s*["'{]?\s*["'`]$/.exec(before);
    const on = attribute && tagRound(this.text, start - attribute[0].length);
    return !!on && fitsTag(on.name, wanted.tag);
  }

  /** Whether a place is on the tag that opens at exactly this line and column. */
  isOnTagAt({ start, tag }: Candidate, { line, column }: SourcePlace): boolean {
    this.step();
    const open = tag ? tagRound(this.text, this.attributeAt(start)) : null;
    if (!open) return false;
    const at = positionsIn(this.text)(open.start);
    return at.line === line && at.column === column;
  }

  /** Where the attribute starts that a list, or the helper's call it is given to, is the value of. */
  private attributeAt(start: number): number {
    const literal = this.literalAt.get(start);
    if (literal) return literal.at;
    const value = this.callOf.get(start)?.at ?? start;
    const name = /\S+\s*=\s*["'{]\s*$/.exec(this.text.slice(Math.max(0, value - 80), value));
    return value - (name?.[0].length ?? 0);
  }
}

/** A place, and the file it is in. */
export interface Found<File> {
  file: File;
  lists: SourceLists;
  candidate: Candidate;
}

/** Which place gives the element its classes: `sole` when one certainly does, of the `count` that may. */
export interface Choice<File> {
  count: number;
  conditional: boolean;
  sole: Found<File> | null;
}

/** The one of several places whose tag holds the element's text first, if just one does and no other may. */
function byPhrase<File>(rivals: Found<File>[], phrase: string | null): Found<File> | null {
  if (phrase === null) return null;
  const said = rivals.map((r) => r.lists.saysPhrase(r.candidate, phrase));
  if (said.includes(null) || said.filter(Boolean).length !== 1) return null;
  return rivals[said.indexOf(true)];
}

/**
 * The one of several places on the tag the page says is the element's, if it is an attribute with exactly the element's
 * classes. The page is not trusted, so it only picks among what was found without its word; and of a helper's string it
 * says too little, since what else the helper is given may be what sets the class.
 */
function byPlace<File>(rivals: Found<File>[], written: SourcePlace | null, inFile: InFile<File>): Found<File> | null {
  if (!written) return null;
  const there = rivals.filter(
    ({ file, lists, candidate }) => inFile(file, written.file) && lists.isOnTagAt(candidate, written),
  );
  return there.length === 1 && there[0].candidate.kind === 'list' ? there[0] : null;
}

/** Which of several: the one the text or the page's own word tells apart, and none when the two disagree. */
function oneOf<File>(rivals: Found<File>[], wanted: Wanted, inFile: InFile<File>): Found<File> | null {
  const said = byPhrase(rivals, wanted.phrase);
  const placed = byPlace(rivals, wanted.written, inFile);
  return said && placed && said !== placed ? null : (said ?? placed);
}

/** Whether a file is the one of the project with this path. */
type InFile<File> = (file: File, path: string) => boolean;

/**
 * Choose between the places found. An attribute with exactly the element's classes, or any string with them, is the one
 * when no other has them and no helper is given them: strings that hold only some don't count beside it. A helper's
 * string is the one only when no string at all may be instead. Where a condition gives the class, none is. Of several, the
 * element's text may tell, or where the page says it is written.
 */
export function choose<File>(found: Found<File>[], wanted: Wanted, inFile: InFile<File> = () => false): Choice<File> {
  const kinds = (...of: PlaceKind[]) => found.filter((f) => of.includes(f.candidate.kind));
  const places = kinds('list', 'helper', 'string');
  if (kinds('conditional').length) return { count: places.length, conditional: true, sole: null };
  const rivals =
    places.length === 1 && places[0].candidate.kind !== 'helper' ? places : kinds('list', 'helper', 'string', 'part');
  const sole = rivals.length === 1 ? rivals[0] : oneOf(rivals, wanted, inFile);
  return { count: rivals.length, conditional: false, sole };
}
