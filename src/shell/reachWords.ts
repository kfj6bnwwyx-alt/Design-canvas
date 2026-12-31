// The words of the switch between a change to a component everywhere and to this one place, and of an edit's row. A count
// is only said as far as it was counted: it can miss instances or take one for two, so none is never said as nought.

import type { ComponentReach } from '../shared/edit.ts';
import type { OnBoard } from './instanceCounts.ts';

export interface ReachWords {
  every: string;
  /** Under "Every …": how many on the board and in how many files. */
  everyNote: string;
  one: string;
  /** Under it: one place in the code, which may be drawn many times. Null where the option says so itself. */
  oneNote: string | null;
}

const files = (n: number, partial: boolean) => `${partial ? 'at least ' : ''}${n} ${n === 1 ? 'file' : 'files'}`;

/** What can be said of the board, or null for nothing. */
function onTheBoard(on: OnBoard | null, partial: boolean): string | null {
  if (!on) return null;
  if (on.unmarked) return 'can’t count these here';
  if (on.count === 0) return null;
  const hedge = partial || on.atLeast || on.waiting > 0 ? 'at least ' : on.unsure ? 'about ' : '';
  return `${hedge}${on.count} found on the board`;
}

export function reachWords({
  name,
  uses,
  partial,
  on,
  marked,
  inList,
}: {
  name: string;
  /** How many files use the component. */
  uses: number;
  /** Some uses may be missing or can't be told, so that both counts may be low. */
  partial: boolean;
  on: OnBoard | null;
  /** The page says where the element is written, so every instance can be previewed. */
  marked: boolean;
  inList: boolean;
}): ReachWords {
  const said = marked ? [onTheBoard(on, partial), files(uses, partial)] : [files(uses, partial), 'preview on this one'];
  return {
    every: `Every ${name}`,
    everyNote: said.filter((s) => s !== null).join(', '),
    one: inList ? 'Every row of this list' : 'Only this one',
    oneNote: inList ? null : 'the one place it’s used',
  };
}

/** What an edit's row says of how far it goes: where one is used is one place in the code, not one on the screen. */
export function reachLine({ name, reach, inList }: ComponentReach): string {
  if (reach === 'every') return `Changes every ${name}`;
  return inList ? 'Changes every row of this list' : 'Changes only where this one is used';
}
