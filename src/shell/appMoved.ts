import type { NotFollowed } from '../shared/appStatus.ts';

/** What to tell someone whose app came up somewhere other than where the canvas was pointed. */

const portOf = (url: URL) => url.port || (url.protocol === 'https:' ? '443' : '80');

/** Where it came up, against where it was looked for: `on port 5174, not 5173`. */
export function cameUpAt(target: string, shownFrom: string): string {
  const [from, to] = [new URL(target), new URL(shownFrom)];
  if (from.hostname === to.hostname) return `on port ${portOf(to)}, not ${portOf(from)}`;
  return `at ${to.hostname}:${portOf(to)}, not ${from.hostname}:${portOf(from)}`;
}

/** The `--target` that would find it there next time, on the same page. */
export function targetFor(target: string, shownFrom: string): string {
  const from = new URL(target);
  return new URL(from.pathname + from.search, shownFrom).href;
}

const CLOSED_KEY = 'canvas:app-moved-closed';

/** Whether someone closed the notice of this move: it stays closed across a reload, and the next move shows again. */
export function moveClosed(moveId: string): boolean {
  try {
    return localStorage.getItem(CLOSED_KEY) === moveId;
  } catch {
    return false;
  }
}

export function closeMove(moveId: string): void {
  try {
    localStorage.setItem(CLOSED_KEY, moveId);
  } catch {
    // Without storage it stays closed only until a reload.
  }
}

/** Why the canvas didn't follow the app to where its script says it is, and what to do. */
export function notFollowedText({ address, why }: NotFollowed): string {
  return why === 'protocol'
    ? `It says it's at ${address}, which the canvas doesn't follow: start the canvas with --target ${address}.`
    : `It says it's at ${address}, one of the canvas's own ports, so the canvas can't show it from there: give the app another port.`;
}
