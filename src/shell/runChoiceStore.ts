import { useSyncExternalStore } from 'react';
import { DEFAULT, parseRunChoice, type RunChoice } from '../shared/runChoice.ts';

// The model and effort this person starts Claude with in this project, sent with everything that starts a run: an ask,
// a send of edits, a comment that asks. Kept in their browser under the project's key, never in the board, undo or a
// file of the project, which can come with a clone.

const key = (project: string) => `canvas:run-choice:${project}`;

/** What's kept for the project; nothing for text the canvas didn't write, or from when it offered something else. */
export function loadRunChoice(project: string): RunChoice {
  try {
    return parseRunChoice(JSON.parse(localStorage.getItem(key(project)) ?? '{}')) ?? {};
  } catch {
    return {};
  }
}

function saveRunChoice(project: string, choice: RunChoice): void {
  try {
    if (choice.model || choice.effort) localStorage.setItem(key(project), JSON.stringify(choice));
    else localStorage.removeItem(key(project));
  } catch {
    // private mode or full: it just won't persist
  }
}

let project: string | null = null;
let choice: RunChoice = {};
const listeners = new Set<() => void>();

function take(next: RunChoice) {
  choice = next;
  for (const hear of listeners) hear();
}

/** Go by what's kept for this project, once it's known which it is. */
export function openRunChoice(which: string | null): void {
  if (which === project) return;
  project = which;
  take(which === null ? {} : loadRunChoice(which));
}

/** Change one of the two; `DEFAULT` leaves it to Claude Code. Something the canvas doesn't offer changes nothing. */
export function chooseRun(part: keyof RunChoice, value: string): void {
  keep({ ...choice, [part]: value });
}

/** Both at once, for a press that says both: a row's effort also picks the row's model. */
export function chooseBoth(model: string, effort: string): void {
  keep({ model, effort });
}

function keep(asked: unknown): void {
  const next = parseRunChoice(asked);
  if (!next) return;
  if (project !== null) saveRunChoice(project, next);
  take(next);
}

/** What goes with a request that starts a run: nothing at all with nothing chosen. */
export const chosenRun = (): { run?: RunChoice } => (choice.model || choice.effort ? { run: choice } : {});

const subscribe = (hear: () => void) => {
  listeners.add(hear);
  return () => void listeners.delete(hear);
};

const now = () => choice;

/** What's chosen now. */
export function useRunChoice(): { model: string; effort: string } {
  const { model = DEFAULT, effort = DEFAULT } = useSyncExternalStore(subscribe, now, now);
  return { model, effort };
}
