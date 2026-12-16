import type { MovedTo } from '../../src/shared/outcome.ts';
import type { Refusable } from '../claudeOnCanvas.ts';

/** What came of asking for a screen: refused, already on the board (reloaded, not added), or added. */
export type AddVerdict =
  | { kind: 'refused'; why: string }
  | { kind: 'skipped' }
  /** `movedTo`: the page sent the new screen to another address, as a redirect does. */
  | { kind: 'added'; movedTo?: MovedTo };

export function addVerdict(said: Refusable): AddVerdict {
  if (typeof said === 'string') return { kind: 'refused', why: said };
  if (said?.existed) return { kind: 'skipped' };
  return said?.movedTo ? { kind: 'added', movedTo: said.movedTo } : { kind: 'added' };
}

/** A screen that was added, and where it is if its page sent it somewhere else. */
export interface AddedScreen {
  page: string;
  device: string;
  /** The address the screen is at, when it isn't `page`. */
  endedAt?: string;
  /** The other screens that show `endedAt` at this size, by name. */
  alsoShownBy?: string[];
  note?: string;
}

export interface AddReport {
  added: AddedScreen[];
  /** Already on the board, so reloaded instead. */
  skipped: { page: string; device: string; why: string }[];
  refused: { page: string; device: string; why: string }[];
}

const ALREADY_THERE = 'The board already had a screen of this page at this size, so it was reloaded, not added again.';

/** What to tell Claude about a screen whose page sent it elsewhere. remove_screen takes every screen at a page and size. */
export function movedNote(page: string, moved: MovedTo): string {
  const sent = `The app sent ${page} to ${moved.page}, so this screen shows ${moved.page} now (list_screens says so).`;
  if (!moved.sharedWith.length) return sent;
  const who = moved.sharedWith.map((n) => `"${n}"`).join(', ');
  return (
    `${sent} ${who} already showed ${moved.page} at this size, so the board now has two screens of it. ` +
    'Tell the user: remove_screen takes every screen of a page at a size, so one of them is for the user to delete.'
  );
}

/** The added screen as reported: with where it ended up when that isn't where it was asked to be. */
export function addedScreen(page: string, device: string, moved?: MovedTo): AddedScreen {
  if (!moved) return { page, device };
  return {
    page,
    device,
    endedAt: moved.page,
    ...(moved.sharedWith.length && { alsoShownBy: moved.sharedWith }),
    note: movedNote(page, moved),
  };
}

/** Put what came of one screen in the list it belongs to. */
export function record(report: AddReport, page: string, device: string, verdict: AddVerdict): void {
  if (verdict.kind === 'refused') report.refused.push({ page, device, why: verdict.why });
  else if (verdict.kind === 'skipped') report.skipped.push({ page, device, why: ALREADY_THERE });
  else report.added.push(addedScreen(page, device, verdict.movedTo));
}
