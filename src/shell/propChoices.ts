// What a person chose of what varies, in the form for making a component (SPEC.md, "Make a component"): which becomes
// a prop, and what it's called. Kept beside the matches, which are read again as they change. Pure.

import { MAX_VARIES, type MatchRead } from '../shared/makeComponent.ts';
import { propNameProblem } from '../shared/propName.ts';
import { type KeyedVaries, keyedVaries } from './whatVaries.ts';

interface Choice {
  place: string;
  on?: boolean;
  name?: string;
}
/** By the key of the row each was made on. */
export type Choices = ReadonlyMap<string, Choice>;

/** One of what varies, as the person has it. */
export interface VariesRow extends KeyedVaries {
  /** What the page calls it. */
  pageName: string;
  /** Why it can't be called what was typed. */
  problem?: string;
}

/** Of a part that no row is kept by now, at this place: other matches may have changed what it's paired by. */
const leftAt = (place: string, choices: Choices, rows: readonly KeyedVaries[]): string[] =>
  [...choices].filter(([key, c]) => c.place === place && !rows.some((r) => r.key === key)).map(([key]) => key);

function choiceFor(row: KeyedVaries, choices: Choices, rows: readonly KeyedVaries[]): Choice | undefined {
  const own = choices.get(row.key);
  if (own || rows.filter((r) => r.place === row.place).length > 1) return own;
  const left = leftAt(row.place, choices, rows);
  return left.length === 1 ? choices.get(left[0]) : undefined;
}

/** The choices with one more made on a row, which is then the only one for its part. */
export function withChoice(
  choices: Choices,
  rows: readonly KeyedVaries[],
  key: string,
  chosen: Pick<Choice, 'on' | 'name'>,
): Choices {
  const row = rows.find((r) => r.key === key);
  if (!row) return choices;
  const next = new Map(choices);
  const had = choiceFor(row, choices, rows);
  if (had && !choices.has(key)) next.delete(leftAt(row.place, choices, rows)[0]);
  return next.set(key, { ...had, ...chosen, place: row.place });
}

function problemOf(row: VariesRow, rows: readonly VariesRow[]): string | null {
  if (!row.on || !row.chosen) return null;
  const isTwice = rows.some((r) => r !== row && r.on && r.name === row.name);
  return propNameProblem(row.name) ?? (isTwice ? `Another prop is called ${row.name}.` : null);
}

/** What differs between the matches left in, each as the person has it, and no more than a request takes. */
export function variesRows(matches: MatchRead[], choices: Choices): VariesRow[] {
  const found = keyedVaries(matches).slice(0, MAX_VARIES);
  const rows = found.map((v): VariesRow => {
    const { on = v.on, name = v.name } = choiceFor(v, choices, found) ?? {};
    return { ...v, on, name, pageName: v.name, ...(name !== v.name && { chosen: true }) };
  });
  return rows.map((row) => {
    const problem = problemOf(row, rows);
    return problem ? { ...row, problem } : row;
  });
}
