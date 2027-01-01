// What the project leaves out of every copy of a page (`.canvas/private.json`), as the board tells every inspector
// (`leave-out`, bridge.ts): a snapshot is one of the copies, and what a person picks, comments on or draws a line to is
// another, which goes to Claude and into the project's files on a board that keeps no snapshots too (a deployed site, a
// draft). It comes with the canvas's config, so it is known before any page is answered.

import { isObject } from '../shared/guards.ts';
import { badSelectorProblem, type PrivateSetting, unreadableSetting } from '../shared/privateSelectors.ts';
import { isSelectorHere } from '../shared/selectorHere.ts';
import { latestOnly } from './latestOnly.ts';
import { acting, reading } from './pageKey.ts';
import { parseLeaveOut } from './snapshots.ts';

const CONFIG = '/__canvas/api/config';
/** While what is named can't be told, everything may be. */
const EVERYTHING = ['*'];

/** The setting, with a selector the browser refuses (which the server can't tell) made the problem it is. */
export function checked(setting: PrivateSetting): PrivateSetting {
  const bad = setting.selectors.find((s) => !isSelectorHere(s));
  return bad === undefined || setting.problem ? setting : { selectors: [], problem: badSelectorProblem(bad) };
}

export class LeaveOutStore {
  private setting: PrivateSetting = parseLeaveOut(undefined);
  private readonly begin = latestOnly();
  private readonly listeners = new Set<() => void>();
  constructor(private readonly fetchFn: (url: string) => Promise<Response> = acting) {}

  /** The setting as the server says it; nothing said is nothing named. */
  take(v: unknown): void {
    const reads = v === undefined || (isObject(v) && Array.isArray(v.selectors));
    const next = reads ? checked(parseLeaveOut(v)) : unreadableSetting();
    if (JSON.stringify(next) === JSON.stringify(this.setting)) return;
    this.setting = next;
    for (const listener of this.listeners) listener();
  }

  /** It changed: read it again. */
  read = (): Promise<void> => {
    const current = this.begin();
    // A refusal says nothing of it, so what was named still is.
    return reading(CONFIG, this.fetchFn)
      .then((c) => {
        if (current() && isObject(c)) this.take(c.leaveOut);
      })
      .catch(() => {});
  };

  /** The selectors to leave out. */
  selectors = (): string[] => (this.setting.problem ? EVERYTHING : this.setting.selectors);

  /** Why the setting can't be used, for the person; null when it can. */
  problem = (): string | null => this.setting.problem;

  subscribe = (listener: () => void): (() => void) => {
    this.listeners.add(listener);
    return () => this.listeners.delete(listener);
  };
}

/** The page's own. */
export const leaveOutStore = new LeaveOutStore();
