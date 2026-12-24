// How a project writes its class lists, counted: what `directSwapSurvey.ts` prints. Pure.

import { type ClassLiteral, classLiterals, placeOf, stringsOf } from '../server/direct/classLiterals.ts';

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
  /** Of the unique ones, those the search would be certain of: in no other string either, on a tag, in no comment. */
  certain: number;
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
  file: SurveyFile;
  literal: ClassLiteral;
  classes: string[];
}

/** Which files have a word in them, a class being one: what keeps a large project from being gone through for each list. */
function wordsOf(files: SurveyFile[]): Map<string, SurveyFile[]> {
  const index = new Map<string, SurveyFile[]>();
  for (const file of files) {
    for (const word of new Set(file.text.split(/[\s"'`]+/))) {
      const having = index.get(word);
      if (having) having.push(file);
      else index.set(word, [file]);
    }
  }
  return index;
}

/** Whether a search for a list would find it here alone, and here on a tag. */
function isCertain({ file, literal, classes }: Listed, index: Map<string, SurveyFile[]>): boolean {
  const place = placeOf(file.text, literal);
  if (place.tag === null || place.commented) return false;
  // Whichever class is looked for finds the same strings, so the one in the fewest files will do.
  const having = (name: string) => index.get(name) ?? [file];
  const known = classes.reduce((a, b) => (having(b).length < having(a).length ? b : a));
  let count = 0;
  for (const { text } of having(known)) {
    count += stringsOf(text, classes, known).length;
    if (count > 1) return false;
  }
  return true;
}

/** The class lists written out in some files, those with the same classes together. */
function listsIn(files: { file: SurveyFile; literals: ClassLiteral[] }[]): Map<string, Listed[]> {
  const lists = new Map<string, Listed[]>();
  for (const { file, literals } of files) {
    for (const literal of literals) {
      const classes = literal.classes.map((c) => c.name);
      const key = keyOf(classes);
      if (!key) continue;
      const same = lists.get(key);
      if (same) same.push({ file, literal, classes });
      else lists.set(key, [{ file, literal, classes }]);
    }
  }
  return lists;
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
  const own = files.filter((f) => f.own).map((file) => ({ file, literals: classLiterals(file.text) }));
  for (const { file, literals } of own) {
    count(file, (counts) => {
      counts.files++;
      dynamicIn(file.text, literals, counts.dynamic);
    });
  }
  const index = wordsOf(files);
  for (const same of listsIn(own).values()) {
    const certain = same.length === 1 && isCertain(same[0], index);
    for (const { file } of same) {
      count(file, (counts) => {
        counts.static++;
        counts[same.length === 1 ? 'unique' : 'duplicated']++;
        if (certain) counts.certain++;
      });
    }
  }
  return { total, byExtension };
}
