// What differs between elements that are alike, which is what a component made of them takes as props. What lines up by
// where it is in each and by what it goes by is compared; what only some have is listed as that, never matched up by
// guess. Pure.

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

/**
 * What makes two parts the same one: where they are and what they go by. By where alone, a badge that only some have
 * would be matched up with the title of the others.
 */
const keyOf = (p: MatchPart): string => [p.path, p.kind, p.hint, p.of ?? ''].join('|');

export interface KeyedVaries extends Varies {
  /** What it is kept by, while the matches change. */
  key: string;
}

/** What differs, in the order it comes in the first that has it. With one match, all of it, switched off. */
export function keyedVaries(matches: MatchRead[]): KeyedVaries[] {
  const alone = matches.length === 1;
  const places = new Map<string, { part: MatchPart; values: Set<string>; in: Set<MatchRead> }>();
  for (const m of matches) {
    for (const part of m.parts) {
      const key = keyOf(part);
      const place = places.get(key) ?? { part, values: new Set(), in: new Set() };
      place.values.add(part.value);
      place.in.add(m);
      places.set(key, place);
    }
  }
  const varies: KeyedVaries[] = [];
  for (const [key, { part, values, in: having }] of places) {
    // One that wasn't read to its end, or that has something private in it, may have it all the same.
    const missing = matches.some((m) => !m.more && !m.hidden && !having.has(m));
    if (!alone && !missing && values.size < 2) continue;
    varies.push({
      key,
      path: part.path,
      kind: part.kind,
      name: nameOf(part),
      values: [...values],
      on: !alone,
      ...(missing && { missing }),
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
