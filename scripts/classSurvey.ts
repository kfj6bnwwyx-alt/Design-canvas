// How a project writes its class lists, counted: what `directSwapSurvey.ts` prints. Pure.

import { choose, type Found, SourceLists, type Wanted, wantedOf } from '../server/direct/candidates.ts';
import type { ClassLiteral } from '../server/direct/classLiterals.ts';
import type { ClassCall } from '../server/direct/helperCalls.ts';
import { isPhrase } from '../server/direct/ownText.ts';
import { contentStart, fitsTag, isCommented, tagRound } from '../server/direct/tags.ts';

/** A file's text, and what of it counts: `own` is source someone writes, the rest is only searched for the same lists. */
export interface SurveyFile {
  ext: string;
  text: string;
  own: boolean;
}

/** Class attributes whose value isn't one list written out. */
export interface Dynamic {
  /** `className={cn('…')}`, `clsx`, `cva` and the like. */
  helper: number;
  /** Any other expression in braces, a template with a value in it included. */
  expression: number;
  /** A quoted value with a template's marks in it (`{{ }}`, `<% %>`, `{ }`). */
  templated: number;
  /** `:class`, `[class.x]`, `[ngClass]`, `class:list`, `class:x`. */
  bound: number;
}

/** The counts for one extension, or for them all. */
export interface Counts {
  files: number;
  /** Class lists written out as an attribute's whole value. */
  static: number;
  /** Of those, the ones whose classes no other such list has, and the rest. */
  unique: number;
  duplicated: number;
  /** Of the lists, those the search would be certain of by their classes, and those by the text after the tag as well. */
  certain: number;
  byText: number;
  /** Strings always given to a helper that have a class the panel changes, and those the search would be certain of. */
  given: number;
  givenCertain: number;
  dynamic: Dynamic;
}

export interface Survey {
  total: Counts;
  byExtension: Record<string, Counts>;
}

const HELPER = /^\{\s*(?:clsx|cn|cx|classnames|classNames|twMerge|twJoin|cva|tv)\s*\(/;
const GIVEN = /(?<=[\s"'`}/])(?:class|className)\s*=\s*(?=["'{])/g;
const BOUND = /(?<=\s)(?::class|v-bind:class|\[class(?:\.[^\]\s]*)?\]|\[ngClass\]|class:[\w-]+)\s*=/g;

const none = (): Counts => ({
  files: 0,
  static: 0,
  unique: 0,
  duplicated: 0,
  certain: 0,
  byText: 0,
  given: 0,
  givenCertain: 0,
  dynamic: { helper: 0, expression: 0, templated: 0, bound: 0 },
});

/** The class attributes of a text that aren't among the lists written out in it. */
function dynamicIn(text: string, literals: ClassLiteral[], counts: Dynamic): void {
  // One written out ends its value where its list starts, a quote (and a brace) after the sign.
  const written = new Set(literals.map((l) => l.at));
  for (const m of text.matchAll(GIVEN)) {
    if (written.has(m.index)) continue;
    const value = text.slice(m.index + m[0].length, m.index + m[0].length + 200);
    if (!value.startsWith('{')) counts.templated++;
    else if (HELPER.test(value)) counts.helper++;
    else counts.expression++;
  }
  counts.bound += text.match(BOUND)?.length ?? 0;
}

const keyOf = (classes: string[]): string => [...new Set(classes)].sort().join(' ');

interface Listed {
  file: ReadFile;
  literal: ClassLiteral;
  classes: string[];
}

/** Which files have a word in them, a class being one: what keeps a large project from being gone through for each list. */
function wordsOf(files: ReadFile[]): Index {
  const index: Index = new Map();
  for (const file of files) {
    for (const word of new Set(file.text.split(/[\s"'`]+/))) {
      const having = index.get(word);
      if (having) having.push(file);
      else index.set(word, [file]);
    }
  }
  return index;
}

/** The classes the panel's fields change: what a swap would be of. */
const CHANGED = /^(?:[\w-]+:)*-?(?:[pm][xytrblse]?|gap(?:-[xy])?|text|leading|rounded|font|fs|fw|w|h|opacity)-/;

/** A file, with its lists read once. */
interface ReadFile extends SurveyFile {
  lists: SourceLists;
}

type Index = Map<string, ReadFile[]>;

/** An element the page would show for a list in the source, as far as the source says. */
interface Shown {
  classes: string[];
  tag: string | null | undefined;
  text: string;
}

/** Searches of a project's files. What is found for an element's classes and tag is kept: most lists are repeated. */
class Searches {
  private readonly kept = new Map<string, Found<ReadFile>[]>();
  constructor(readonly index: Index) {}

  /** What a search for an element would choose, changing `from`. */
  sole({ classes, tag, text }: Shown, from: string): Found<ReadFile> | null {
    // A component may render anything.
    const own = tag && fitsTag(tag, tag) ? tag : 'div';
    const wanted = wantedOf({ classes: classes.join(' '), html: `<${own}>`, text }, [from]);
    const key = `${own} ${from} ${keyOf(classes)}`;
    const found = this.kept.get(key) ?? this.search(wanted);
    this.kept.set(key, found);
    return choose(found, wanted).sole;
  }

  private search(wanted: Wanted): Found<ReadFile>[] {
    return (this.index.get(wanted.from[0]) ?? []).flatMap((file) =>
      file.lists.candidates(wanted).map((candidate) => ({ file, lists: file.lists, candidate })),
    );
  }
}

/** Whether what was chosen is this place, and one that is written to. */
const isHere = (sole: Found<ReadFile> | null, file: ReadFile, start: number): boolean =>
  sole?.file === file &&
  sole.candidate.start === start &&
  sole.candidate.classes !== null &&
  sole.candidate.tag !== null &&
  !isCommented(file.text, start);

/** The text a tag holds first, or none. */
function textAfter(text: string, at: number): string {
  const tag = tagRound(text, at);
  const from = tag && contentStart(text, tag.end);
  return from
    ? text
        .slice(from, from + 500)
        .split('<')[0]
        .trim()
    : '';
}

/** Whether a search would be certain of a list by its classes, or by its text too. */
function certainOf(
  { file, literal, classes }: Listed,
  repeated: boolean,
  searches: Searches,
): 'certain' | 'byText' | null {
  const text = textAfter(file.text, literal.at);
  // One written more than once can only be told by its text, so nothing is looked for where that can't.
  if (repeated && !isPhrase(text)) return null;
  // Whichever class is looked for finds the same lists, so failing one the panel changes, the one in the fewest files.
  const having = (name: string) => searches.index.get(name)?.length ?? 0;
  const from = classes.find((c) => CHANGED.test(c)) ?? classes.reduce((a, b) => (having(b) < having(a) ? b : a));
  const shown = { classes, tag: tagRound(file.text, literal.at)?.name, text: '' };
  if (isHere(searches.sole(shown, from), file, literal.start)) return 'certain';
  return text && isHere(searches.sole({ ...shown, text }, from), file, literal.start) ? 'byText' : null;
}

/** The strings always given to a helper in a call, and how many of them a search would be certain of. */
function givenIn(file: ReadFile, { sure, tag }: ClassCall, searches: Searches): { given: number; certain: number } {
  const classes = [...new Set(sure.flatMap((s) => s.classes.map((c) => c.name)))];
  const changed = sure.flatMap(({ start, classes: own }) => {
    const from = own.find((c) => CHANGED.test(c.name))?.name;
    return from ? [{ start, from }] : [];
  });
  const certain = changed.filter(({ start, from }) =>
    isHere(searches.sole({ classes, tag, text: '' }, from), file, start),
  );
  return { given: changed.length, certain: certain.length };
}

/** The class lists written out in some files, those with the same classes together. */
function listsIn(files: ReadFile[]): Map<string, Listed[]> {
  const found = new Map<string, Listed[]>();
  for (const file of files) {
    for (const literal of file.lists.literals) {
      const classes = literal.classes.map((c) => c.name);
      const key = keyOf(classes);
      if (!key) continue;
      const same = found.get(key);
      if (same) same.push({ file, literal, classes });
      else found.set(key, [{ file, literal, classes }]);
    }
  }
  return found;
}

/** Count the class lists of a project's files. */
export function surveyOf(files: SurveyFile[]): Survey {
  const total = none();
  const byExtension: Record<string, Counts> = {};
  const count = (file: SurveyFile, add: (counts: Counts) => void) => {
    byExtension[file.ext] ??= none();
    add(total);
    add(byExtension[file.ext]);
  };
  const read = files.map((file): ReadFile => ({ ...file, lists: new SourceLists(file.text) }));
  const own = read.filter((f) => f.own);
  const searches = new Searches(wordsOf(read));
  for (const file of own) {
    const calls = file.lists.calls.map((call) => givenIn(file, call, searches));
    count(file, (counts) => {
      counts.files++;
      dynamicIn(file.text, file.lists.literals, counts.dynamic);
      for (const { given, certain } of calls) {
        counts.given += given;
        counts.givenCertain += certain;
      }
    });
  }
  for (const same of listsIn(own).values()) {
    for (const listed of same) {
      const how = certainOf(listed, same.length > 1, searches);
      count(listed.file, (counts) => {
        counts.static++;
        counts[same.length === 1 ? 'unique' : 'duplicated']++;
        if (how) counts[how]++;
      });
    }
  }
  return { total, byExtension };
}
