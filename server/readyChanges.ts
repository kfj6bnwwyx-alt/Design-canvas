// Who signed a screen off as ready for dev, and when: the saved board only says that it is, so each save is compared
// with the one before it and what changed is told to the activity log.
import { isObject } from '../src/shared/guards.ts';

/** A screen whose ready flag is not what it was. */
export interface ReadyChange {
  /** The screen's id on the board. */
  id: string;
  /** What the screen is called on the board: its name, else its page. */
  name: string;
  page: string;
  /** Now ready (true), or no longer (false). */
  ready: boolean;
}

interface Seen {
  name: string;
  page: string;
  ready: boolean;
}

/** The screens of a saved board by id, read as untrusted: anything that isn't a screen is passed over. */
function screensOf(board: unknown): Map<string, Seen> {
  const frames = isObject(board) && Array.isArray(board.frames) ? board.frames : [];
  const seen = new Map<string, Seen>();
  for (const f of frames) {
    if (!isObject(f) || typeof f.id !== 'string' || typeof f.path !== 'string') continue;
    const name = typeof f.name === 'string' && f.name.trim() ? f.name.trim().slice(0, 200) : f.path;
    seen.set(f.id, { name, page: f.path, ready: f.ready === true });
  }
  return seen;
}

/**
 * The screens marked ready, or taken off ready, between two saves. A new screen that arrives ready counts; one taken
 * off the board doesn't, since nobody withdrew its sign-off.
 * With no earlier save every screen starts from not ready.
 */
export function readyChanges(before: unknown, after: unknown): ReadyChange[] {
  const was = screensOf(before);
  const changes: ReadyChange[] = [];
  for (const [id, now] of screensOf(after)) {
    if (now.ready !== (was.get(id)?.ready ?? false))
      changes.push({ id, name: now.name, page: now.page, ready: now.ready });
  }
  return changes;
}
