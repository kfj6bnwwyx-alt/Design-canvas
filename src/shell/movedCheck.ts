// Whether the places a component was put in look as they did before (SPEC.md, "Make a component"): each match measured
// as the form was sent, and again once the run is over. What isn't certain is said to be so: a match whose page
// couldn't be read is not checked, never one that didn't move. Pure; movedRun.ts does the looking.

import type { MatchPart, MatchRead } from '../shared/makeComponent.ts';
import { pageKey } from '../shared/paths.ts';
import { STYLE_PROPS } from '../shared/protocol.ts';
import type { TakenOut } from '../shared/similar.ts';
import { clip } from '../shared/text.ts';
import { matchKey } from './makeForm.ts';

/** A screen's matches as they were, and as they are: null in the place of one it no longer finds, or for no answer. */
export interface Looked {
  frameId: string;
  before: MatchRead[];
  after: (MatchRead | null)[] | null;
}

export interface MovedRow extends TakenOut {
  /** What is different of it. */
  what: string[];
  /** The screen it was seen in. */
  frameId: string;
  /** What it said. */
  label: string;
  /** What finds it now, where something surely does. */
  now: string | null;
}

export interface Moved {
  same: number;
  differ: MovedRow[];
  /** They look the same, in another place. */
  shifted: number;
  /** Their page couldn't be looked at. */
  unchecked: number;
  /** Of the same and the shifted, how many have more in them than was read. */
  partly: number;
}

/** What one match came to, the worst last: of the sizes that show it, that one stands. */
const WORST = ['same', 'shifted', 'unchecked', 'differ'] as const;
interface Verdict {
  is: (typeof WORST)[number];
  what: string[];
}

/** A page may be laid out a fraction off, and the person is told of a pixel no more than this. */
const PIXEL = 1;
const HAIR = 0.1;
const MOST_WORDS = 40;

const far = (a: number, b: number) => Math.abs(a - b) > PIXEL;
const px = (n: number) => `${Math.round(n * 10) / 10}px`;

/** Styles come as a page computes them, where a length can be a hair off with nothing changed. */
function sameStyle(a: string, b: string): boolean {
  if (a === b) return true;
  const [x, y] = [a, b].map((v) => /^(-?[\d.]+)px$/.exec(v)?.[1]);
  return x !== undefined && y !== undefined && Math.abs(Number(x) - Number(y)) <= HAIR;
}

const boxChanges = (before: MatchRead, after: MatchRead): string[] =>
  (['width', 'height'] as const)
    .filter((side) => far(before.rect[side], after.rect[side]))
    .map((side) => `${side} ${px(after.rect[side])}, was ${px(before.rect[side])}`);

/** Its width and height are its box's, compared above. */
const styleChanges = (before: MatchRead, after: MatchRead): string[] =>
  STYLE_PROPS.filter((prop) => prop !== 'width' && prop !== 'height')
    .filter((prop) => !sameStyle(before.styles[prop], after.styles[prop]))
    .map((prop) => `${prop} ${after.styles[prop]}, was ${before.styles[prop]}`);

/** The values of a kind in the order they come, wherever in it: a component may put them in elements of its own. */
const valuesOf = (m: MatchRead, kind: MatchPart['kind']): string[] =>
  m.parts.filter((p) => p.kind === kind).map((p) => p.value);

const quoted = (words: string) => `“${clip(words, MOST_WORDS)}”`;

function contentChanges(before: MatchRead, after: MatchRead): string[] {
  const words = [after, before].map((m) => valuesOf(m, 'text').join(' '));
  const differs = (kind: MatchPart['kind']) => valuesOf(before, kind).join('\n') !== valuesOf(after, kind).join('\n');
  return [
    ...(words[0] === words[1] ? [] : [`words ${quoted(words[0])}, was ${quoted(words[1])}`]),
    ...(differs('image') ? ['a picture in it'] : []),
    ...(differs('link') ? ['a link in it'] : []),
    ...(differs('colour') ? ['a colour in it'] : []),
  ];
}

function judge(before: MatchRead, after: MatchRead | null | undefined): Verdict {
  if (after === undefined) return { is: 'unchecked', what: [] };
  // What a dialog or menu held is gone with it when its page loads again, whatever became of it.
  if (after === null) return before.inLayer ? { is: 'unchecked', what: [] } : { is: 'differ', what: ['not found'] };
  if (pageKey(after.page) !== pageKey(before.page)) return { is: 'unchecked', what: [] };
  const what = [...boxChanges(before, after), ...styleChanges(before, after), ...contentChanges(before, after)];
  if (what.length) return { is: 'differ', what };
  const isShifted = far(before.rect.x, after.rect.x) || far(before.rect.y, after.rect.y);
  return { is: isShifted ? 'shifted' : 'same', what };
}

interface Judged extends Verdict {
  row: MovedRow;
  partly: boolean;
}

function judged(frameId: string, before: MatchRead, after: MatchRead | null | undefined): Judged {
  const verdict = judge(before, after);
  const { page, selector } = before;
  const label = before.parts.find((p) => p.kind === 'text')?.value ?? selector;
  const now = after && !after.ambiguous ? after.selector : null;
  return {
    ...verdict,
    row: { page, selector, what: verdict.what, frameId, label, now },
    partly: !!before.more || !!after?.more,
  };
}

const worse = (a: Judged, b: Judged): Judged => (WORST.indexOf(b.is) > WORST.indexOf(a.is) ? b : a);

/** What became of every match asked for, each once, however many sizes of its page are on the board. */
export function movedOnBoard(looks: readonly Looked[], asked: readonly TakenOut[]): Moved {
  const all = new Map<string, Judged>();
  for (const { frameId, before, after } of looks) {
    before.forEach((match, i) => {
      const found = judged(frameId, match, after ? after[i] : undefined);
      const had = all.get(matchKey(match));
      all.set(matchKey(match), had ? worse(had, found) : found);
    });
  }
  const list = [...all.values()];
  const count = (is: Verdict['is']) => list.filter((j) => j.is === is).length;
  const unseen = new Set(asked.map(matchKey).filter((key) => !all.has(key))).size;
  return {
    same: count('same'),
    differ: list.filter((j) => j.is === 'differ').map((j) => j.row),
    shifted: count('shifted'),
    unchecked: count('unchecked') + unseen,
    partly: list.filter((j) => j.partly && (j.is === 'same' || j.is === 'shifted')).length,
  };
}

/** One screen's: by order among its matches, since their classes and what finds them may have changed. */
export const moved = (before: MatchRead[], after: (MatchRead | null)[] | null): Moved =>
  movedOnBoard([{ frameId: '', before, after }], []);

/** Nothing is different, in another place or left to look at. */
export const isStill = ({ differ, shifted, unchecked }: Moved): boolean => !differ.length && !shifted && !unchecked;

const verb = (n: number) => `${n} ${n === 1 ? 'looks' : 'look'}`;

export function headline(got: Moved): string {
  const { same, differ, shifted, unchecked } = got;
  if (isStill(got) && same) return 'Nothing moved';
  const parts = [
    differ.length ? `${verb(differ.length)} different` : same ? `${verb(same)} the same` : '',
    shifted ? `${verb(shifted)} the same in another place` : '',
    unchecked ? `${unchecked} not checked` : '',
  ];
  return parts.filter(Boolean).join(', ');
}

/** What the headline leaves out: what was looked at, and what was not. */
export function notesOf({ same, shifted, differ, unchecked, partly }: Moved): string[] {
  return [
    ...(same || shifted || differ.length
      ? ['Compared: the size, place and look of each, and the words, pictures, links and colours in it.']
      : []),
    ...(partly
      ? [`${partly} ${partly === 1 ? 'has' : 'have'} more in ${partly === 1 ? 'it' : 'them'} than was read.`]
      : []),
    ...(unchecked
      ? ['Not checked: the screen was closed, in use, on another page or didn’t answer, or what it was in was shut.']
      : []),
  ];
}
