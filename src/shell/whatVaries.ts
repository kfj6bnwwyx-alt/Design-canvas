// What differs between elements that are alike, which is what a component made of them takes as props. What lines up by
// where it is in each is compared; what only some have is listed as that, never matched up by guess. Pure.

import type { MatchPart, MatchRead, Varies } from '../shared/makeComponent.ts';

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

/** Two colours can be at one place: of the words, and of what is behind them. */
const keyOf = (p: MatchPart): string => `${p.path}|${p.kind}|${p.kind === 'colour' ? p.hint : ''}`;

/** What differs, in the order it comes in the first that has it. With one match, all of it, switched off. */
export function whatVaries(matches: MatchRead[]): Varies[] {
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
  const varies: Varies[] = [];
  for (const { part, values, in: having } of places.values()) {
    // One that wasn't read to its end may have it further on.
    const missing = matches.some((m) => !m.more && !having.has(m));
    if (!alone && !missing && values.size < 2) continue;
    varies.push({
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
