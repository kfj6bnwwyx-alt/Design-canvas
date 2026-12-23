// Who has each sent edit that someone is applying, as the server tells the board (the `edit-takes` event): the run
// started from the board or a connected session, never which session, and until when that holds with nothing heard.

import { isObject } from './guards.ts';
import { isId } from './ids.ts';

export interface EditHold {
  by: 'run' | 'session';
  /** When it stops holding unless the holder is heard from again (ms since the epoch). */
  until: number;
}

export type EditHolds = Record<string, EditHold>;

const isHold = (h: unknown): h is EditHold =>
  isObject(h) && (h.by === 'run' || h.by === 'session') && typeof h.until === 'number';

/** The holds in an event, keeping only well-formed ones. */
export function parseHolds(data: unknown): EditHolds {
  if (!isObject(data)) return {};
  return Object.fromEntries(
    Object.entries(data)
      .filter((entry): entry is [string, EditHold] => isId(entry[0]) && isHold(entry[1]))
      .map(([id, { by, until }]) => [id, { by, until }]),
  );
}

/** The hold on an edit that still stands. */
export function holdOn(holds: EditHolds, id: string, now: number): EditHold | undefined {
  const hold = holds[id];
  return hold && now < hold.until ? hold : undefined;
}
