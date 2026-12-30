// Whether a file gives a component to something other than a tag of its own (`as={Button}`, `const B = Button`,
// `createElement(Button)`): what is drawn there can't be counted, so the file's uses may be more than its tags.

import { withoutImports } from './importedNames.ts';

const NAME = /(?<![\w$.])[A-Za-z_$][\w$.]*/g;
/** Lists of names: what is exported, which gives nothing away, and what a Vue component may write a tag of. */
const LISTS = /(?<![\w$.])(?:export|components\s*:)\s*\{[^{}]*/g;
/** Vue's `:is="Button"` and any other bound attribute, whose quotes hold code, and `is="Button"`, which names one. */
const VUE_BOUND = /(?<![\w$-])(?:(?:v-bind)?:[\w.-]+|is)\s*=\s*("[^"]*"|'[^']*')/g;

/** What is left of such a list: the components a tag is written of by another name (`{ MyBtn: Button }`). */
function renamed(list: string): string {
  if (list.startsWith('export')) return ' ';
  const entries = list
    .slice(list.indexOf('{') + 1)
    .split(',')
    .map((entry) => entry.split(':').map((s) => s.trim()));
  return entries.map(([key, value]) => (value && value !== key ? ` = ${value};` : ' ')).join('');
}

/** What stands before and after the name, without blanks: the last few characters, and the next one. */
function around(code: string, from: number, to: number): [string, string] {
  // A name is where a value goes only right after what opens one, so no further than a few blanks are looked over.
  const before = code
    .slice(Math.max(0, from - 200), from)
    .trimEnd()
    .slice(-7);
  return [before, code.slice(to, to + 200).trimStart()[0] ?? ''];
}

function isValue(code: string, from: number, to: number): boolean {
  const [before, next] = around(code, from, to);
  if (!/(?:[=(,{[?:]|\|\||&&|=>|(?<![\w$.])return)$/.test(before)) return false;
  // `Button = …` names something new, and `{ Button: … }` is only a key.
  return next !== '=' && !(next === ':' && /[{,]$/.test(before));
}

export function givesAway(code: string, text: string, kind: string, isIts: (name: string) => boolean): boolean {
  if (kind === 'vue') {
    for (const [, value] of text.matchAll(VUE_BOUND)) if (value.match(NAME)?.some(isIts)) return true;
  }
  const rest = withoutImports(code).replace(LISTS, renamed);
  for (const m of rest.matchAll(NAME)) {
    if (isIts(m[0]) && isValue(rest, m.index, m.index + m[0].length)) return true;
  }
  return false;
}
