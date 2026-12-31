// Whether the places a component was put in look as they did before (SPEC.md, "Make a component"): each match measured
// as the form was sent, and again once the run is over. What isn't certain is said to be so: a match that couldn't be
// read whole, or not at all, is not checked and never one that didn't move. Pure; movedRun.ts does the looking.

import type { MatchRead } from '../shared/makeComponent.ts';
import { pageKey } from '../shared/paths.ts';
import { UNREAD, type Unread } from '../shared/placeLook.ts';
import type { TakenOut } from '../shared/similar.ts';
import { compareLooks, isFar, strongerNote } from './compareLooks.ts';
import { matchKey } from './makeForm.ts';

/** Why one was not checked, as it's told: after how many. */
const REASONS = {
  gone: 'couldn’t be found again.',
  unseen: 'couldn’t be measured before Claude began.',
  unkept: 'took more room than the browser keeps for a tab, so how they looked was lost as this one loaded again.',
  late: 'waited for other work, and the code was changing as this began, so how they looked just before isn’t known.',
  offBoard: 'their screen is no longer on the board.',
  resized: 'their screen has another size now.',
  inUse: 'their screen is in use, and still shows the older code.',
  oldCode: 'their page didn’t load the new code.',
  silent: 'their page didn’t answer.',
  page: 'their screen shows another page now.',
  changing: 'the code went on changing.',
  built: 'are built of other elements inside, so not all of it could be compared.',
  private: 'have something private in them, which isn’t read.',
  long: 'have too much in them to compare.',
  closed: 'have a frame, a film or a drawing in them that can’t be read.',
  preview: 'have the preview of an edit on them, which would hide a change.',
} as const satisfies Record<Unread | 'built' | string, string>;
export type Why = keyof typeof REASONS;

/** A screen's matches as they were, and as they are: null in the place of one it no longer finds, or why there are none. */
export interface Looked {
  frameId: string;
  before: MatchRead[];
  after: (MatchRead | null)[] | Why;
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
  /** Nothing certain is known of these, and why, by how many. */
  unchecked: number;
  why: Partial<Record<Why, number>>;
  /** Of those that differ, how many say something else and are otherwise as they were. */
  onlyWords: number;
  /** Some have a colour that a wide-gamut screen shows stronger before or after; absent where none has. */
  stronger?: true;
}

/** What one match came to, the worst last: of the sizes that show it, that one stands. */
const WORST = ['same', 'shifted', 'unchecked', 'differ'] as const;
interface Verdict {
  is: (typeof WORST)[number];
  what: string[];
  why?: Why;
  onlyWords?: boolean;
  stronger?: boolean;
}

const unchecked = (why: Why): Verdict => ({ is: 'unchecked', what: [], why });

function judge(before: MatchRead, after: MatchRead | null | Why): Verdict {
  if (typeof after === 'string') return unchecked(after);
  if (after === null) return unchecked('gone');
  if (pageKey(after.page) !== pageKey(before.page)) return unchecked('page');
  if (!before.look || !after.look) return unchecked('unseen');
  // Seen in one look and not in the other, it would be told as a change of the page's own.
  if (before.look.unread === 'preview' || after.look.unread === 'preview') return unchecked('preview');
  const { what, unsure, onlyWords, stronger } = compareLooks(before.look, after.look);
  if (what.length) return { is: 'differ', what, onlyWords, stronger };
  if (unsure) return { ...unchecked(unsure), stronger };
  const isShifted = isFar(before.rect.x, after.rect.x) || isFar(before.rect.y, after.rect.y);
  return { is: isShifted ? 'shifted' : 'same', what, stronger };
}

interface Judged extends Verdict {
  row: MovedRow;
}

function judged(frameId: string, before: MatchRead, after: MatchRead | null | Why): Judged {
  const verdict = judge(before, after);
  const { page, selector } = before;
  const label = before.parts.find((p) => p.kind === 'text')?.value ?? selector;
  const now = after && typeof after !== 'string' && !after.ambiguous ? after.selector : null;
  return { ...verdict, row: { page, selector, what: verdict.what, frameId, label, now } };
}

const worse = (a: Judged, b: Judged): Judged => (WORST.indexOf(b.is) > WORST.indexOf(a.is) ? b : a);

/**
 * What became of every match asked for, each once, however many sizes of its page are on the board. `noLook` is why
 * some may have no look from before.
 */
export function movedOnBoard(
  looks: readonly Looked[],
  asked: readonly TakenOut[],
  noLook: 'unseen' | 'unkept' = 'unseen',
): Moved {
  const all = new Map<string, Judged>();
  const stronger: true[] = [];
  for (const { frameId, before, after } of looks) {
    before.forEach((match, i) => {
      const found = judged(frameId, match, typeof after === 'string' ? after : (after[i] ?? null));
      if (found.stronger) stronger.push(true);
      const had = all.get(matchKey(match));
      all.set(matchKey(match), had ? worse(had, found) : found);
    });
  }
  const list = [...all.values()];
  const count = (is: Verdict['is']) => list.filter((j) => j.is === is).length;
  const unseen = new Set(asked.map(matchKey).filter((key) => !all.has(key))).size;
  const why: Moved['why'] = unseen ? { [noLook]: unseen } : {};
  for (const j of list) if (j.is === 'unchecked' && j.why) why[j.why] = (why[j.why] ?? 0) + 1;
  return {
    same: count('same'),
    differ: list.filter((j) => j.is === 'differ').map((j) => j.row),
    shifted: count('shifted'),
    unchecked: count('unchecked') + unseen,
    why,
    onlyWords: list.filter((j) => j.is === 'differ' && j.onlyWords).length,
    ...(stronger.length && { stronger: true as const }),
  };
}

/** One screen's: by order among its matches, since their classes and what finds them may have changed. */
export const moved = (before: MatchRead[], after: Looked['after']): Moved =>
  movedOnBoard([{ frameId: '', before, after }], []);

/** Looking on would say no more: all is as it was, but for what can't be read however often it's looked at. */
export const isSettled = ({ differ, shifted, why }: Moved): boolean =>
  !differ.length && !shifted && Object.keys(why).every((w) => UNREAD.some((u) => u === w));

const verb = (n: number) => `${n} ${n === 1 ? 'looks' : 'look'}`;

export function headline({ same, differ, shifted, unchecked }: Moved): string {
  if (same && !differ.length && !shifted && !unchecked) return 'Nothing moved';
  const parts = [
    differ.length ? `${verb(differ.length)} different` : same ? `${verb(same)} the same` : '',
    shifted ? `${verb(shifted)} the same in another place` : '',
    unchecked ? `${unchecked} not checked` : '',
  ];
  return parts.filter(Boolean).join(', ');
}

/** What the headline leaves out: why some were not checked, what was compared, and what never is. */
export function notesOf({ same, shifted, differ, why, onlyWords, stronger }: Moved): string[] {
  const reasons = Object.entries(why).map(([w, n]) => `Not checked, ${n}: ${REASONS[w as Why]}`);
  return [
    ...reasons,
    ...(onlyWords
      ? [
          `Only words and the room they take differ in ${onlyWords === differ.length ? 'these' : onlyWords}: that may be the page’s own data.`,
        ]
      : []),
    ...(stronger ? [strongerNote('before the change or after it')] : []),
    ...(same || shifted || differ.length
      ? [
          'Compared: the place, size, styles, words, pictures and links of each and what is in it, at the sizes on the board. Nothing outside them was looked at.',
        ]
      : []),
  ];
}
