// What differs between elements that are alike, which is what a component made of them takes as props. What lines up by
// where it is in each and by what it goes by is compared; what only some have is listed as that, never matched up by
// guess. Where some have more parts than others, a tag says too little to go by, and those parts are listed apart. Pure.

import { MAX_EXAMPLES, type MatchPart, type MatchRead, type Varies } from '../shared/makeComponent.ts';
import { STYLE_PROPS, type StyleProp } from '../shared/protocol.ts';
import { clip } from '../shared/text.ts';

const MAX_NAME = 40;

/** What a tag that says nothing of what is in it gives way to: the kind of part it is. */
const PLAIN = new Set(
  'a abbr b body cite code dd div dl dt em figcaption figure i img li main ol p picture q s section small span strong sub sup svg table tbody td th thead tr u ul'.split(
    ' ',
  ),
);
const BY_TAG: Record<string, string> = { button: 'label', time: 'date', color: 'textColor' };
/** No name for a prop: a word of the language, or one a framework keeps to itself. */
const KEPT = new Set(
  'arguments async await break case catch children class classname const constructor continue debugger default delete do else enum eval export extends false finally for function if implements import in instanceof interface is key let new null package private protected prototype public ref return slot static style super switch this throw true try typeof var void while with yield'.split(
    ' ',
  ),
);

const camel = (hint: string): string =>
  hint
    .split(/[^A-Za-z0-9]+/)
    .filter(Boolean)
    .map((word, i) => (i ? word[0].toUpperCase() : word[0].toLowerCase()) + word.slice(1))
    .join('')
    .slice(0, MAX_NAME);

function nameOf({ kind, hint }: MatchPart): string {
  if (/^h[1-6]$/.test(hint)) return 'title';
  if (Object.hasOwn(BY_TAG, hint)) return BY_TAG[hint];
  const name = PLAIN.has(hint) ? '' : camel(hint);
  return /^[a-z]/.test(name) && !KEPT.has(name.toLowerCase()) ? name : kind;
}

/** Each with a name of its own: the second `text` is `text2`, unless something is called that. */
function named(all: { name: string }[]): void {
  const taken = new Set(all.map((v) => v.name));
  const used = new Set<string>();
  for (const v of all) {
    const first = v.name;
    for (let n = 2; used.has(v.name); n++) if (!taken.has(first + n)) v.name = first + n;
    used.add(v.name);
  }
}

/** What a part goes by at its place: by place alone, a badge that only some have would be matched with a title. */
const placeOf = (p: MatchPart): string => [p.path, p.kind, p.hint, p.of ?? ''].join('|');

/** What a colour is of, wherever that is. */
const colourOf = (p: MatchPart): string => [p.kind, p.hint, p.of ?? ''].join('|');

/** What makes two parts the same one: a tag alone says so only among as many. */
const placeKey = (p: MatchPart): string => (p.tagOnly && p.among ? `${placeOf(p)}|${p.among}` : placeOf(p));

/** How many children there are in each element that a part leads through, by that element's path. */
function countsOf({ path, among }: MatchPart): [string, string][] {
  const steps = path.split('.');
  return among ? among.split('.').map((n, i) => [steps.slice(0, i).join('.'), n]) : [];
}

/** Whether a tag is all that would match this part with those of others, where some have more parts than others. */
function apartIn(matches: MatchRead[]): (part: MatchPart) => boolean {
  const seen = new Map<string, Set<string>>();
  for (const m of matches)
    for (const [at, n] of m.parts.flatMap(countsOf)) seen.set(at, (seen.get(at) ?? new Set()).add(n));
  return (part) => !!part.tagOnly && countsOf(part).some(([at]) => (seen.get(at)?.size ?? 0) > 1);
}

/** What a part goes by where its tags alone lead to it. */
const tagsKey = (p: MatchPart): string => [p.tags, p.kind, p.hint, p.of ?? ''].join('|');

/**
 * What the parts are paired by. One that would be listed apart is not, where every match has one that the same tags lead
 * to, each the only one of its tag beside its siblings: a title is that wherever a badge before it puts it.
 */
function pairing(matches: MatchRead[]): { isApart: (part: MatchPart) => boolean; keyOf: (part: MatchPart) => string } {
  const isLoose = apartIn(matches);
  const byTags = hadBy(
    matches.map((m) => ({ ...m, parts: m.parts.filter((p) => p.tags && isLoose(p)) })),
    tagsKey,
  );
  const isPaired = (p: MatchPart) => !!p.tags && isLoose(p) && byTags.get(tagsKey(p))?.in.size === matches.length;
  return {
    isApart: (p) => isLoose(p) && !isPaired(p),
    keyOf: (p) => (isPaired(p) ? `tags|${tagsKey(p)}` : placeKey(p)),
  };
}

export interface KeyedVaries extends Varies {
  /** What it is kept by, while the matches change. */
  key: string;
}

/** What the matches have of one part: its values, and which of them have it. */
interface Had {
  part: MatchPart;
  values: Set<string>;
  in: Set<MatchRead>;
}

function hadBy(matches: MatchRead[], by: (part: MatchPart) => string): Map<string, Had> {
  const all = new Map<string, Had>();
  for (const m of matches) {
    for (const part of m.parts) {
      const had = all.get(by(part)) ?? { part, values: new Set(), in: new Set() };
      had.values.add(part.value);
      had.in.add(m);
      all.set(by(part), had);
    }
  }
  return all;
}

/** What differs, in the order it comes in the first that has it. With one match, all of it, switched off. */
export function keyedVaries(matches: MatchRead[]): KeyedVaries[] {
  const alone = matches.length === 1;
  const { isApart, keyOf } = pairing(matches);
  const places = hadBy(matches, placeOf);
  const colours = hadBy(matches, colourOf);
  // At its place every one has this and says the same, whichever part of it that is; or it's the colour of them all.
  const isSame = (part: MatchPart): boolean => {
    if (part.kind === 'colour' && isApart(part) && colours.get(colourOf(part))?.values.size === 1) return true;
    const there = places.get(placeOf(part));
    return there?.in.size === matches.length && there.values.size === 1;
  };
  const varies: KeyedVaries[] = [];
  for (const [key, { part, values, in: having }] of hadBy(matches, keyOf)) {
    const unpaired = isApart(part);
    // One that wasn't read to its end, or that has something private in it, may have it all the same.
    const missing = !unpaired && matches.some((m) => !m.more && !m.hidden && !having.has(m));
    if (!alone && (isSame(part) || (!unpaired && !missing && values.size < 2))) continue;
    varies.push({
      key,
      path: part.path,
      kind: part.kind,
      name: nameOf(part),
      values: [...values],
      on: !alone,
      ...(missing && { missing }),
      ...(unpaired && { unpaired }),
    });
  }
  named(varies);
  return varies;
}

export const whatVaries = (matches: MatchRead[]): Varies[] => keyedVaries(matches).map(({ key: _, ...v }) => v);

/** A style, or the classes, that aren't the same for every match. */
export interface LookVaries {
  of: string;
  /** What it is among them, as Claude is told it. */
  line: string;
}

/** Its size follows from what is in it, and its colours are among what varies already. */
const SAID_ELSEWHERE: readonly StyleProp[] = ['width', 'height', 'color', 'background-color'];
const LOOKED_AT = STYLE_PROPS.filter((p) => !SAID_ELSEWHERE.includes(p));
const MAX_SHOWN = 100;

function lookOf(of: string, values: string[]): LookVaries[] {
  const all = [...new Set(values)];
  if (all.length < 2) return [];
  const some = all.slice(0, MAX_EXAMPLES).map((v) => clip(v, MAX_SHOWN));
  const rest = all.length > some.length ? `, and ${all.length - some.length} more` : '';
  return [{ of, line: `${of}: ${some.join(', ')}${rest}` }];
}

/** How the matches' own look differs, their classes first. What is inside them is not looked at. */
export function looksVary(matches: readonly MatchRead[]): LookVaries[] {
  const classes = matches.map((m) => `“${(m.classes ?? '').split(/\s+/).filter(Boolean).join(' ')}”`);
  return [
    ...lookOf('classes', classes),
    ...LOOKED_AT.flatMap((p) =>
      lookOf(
        p,
        matches.map((m) => m.styles?.[p] ?? ''),
      ),
    ),
  ];
}
