import { type Reading, type Trial, trialResult } from './fit.ts';

/** How long a trial waits for the page to answer the screen's resize, in ms. */
export const TRIAL_WAIT = 3000;

/** What a page has shown of following its window: not yet, that it doesn't, or that it does (for good). */
type Standing = 'failed' | 'confirmed';

/**
 * The screens whose page is on trial (`Trial` in fit.ts): just taken to size itself to the window, or kept from an
 * earlier visit and shown a new window size. Also what pages have shown. A page that doesn't follow its window by a
 * different ratio is given up for good (`failed`) and one that does is kept (`confirmed`), so a verdict can't be
 * taken back and given again without end. A trial with no answer in time proves nothing either way: it is followed
 * again, as a slow machine may be to blame, and can be tried again.
 */
export class WindowTrials {
  private readonly trials = new Map<string, { trial: Trial; timer: ReturnType<typeof setTimeout> }>();
  private readonly standing = new Map<string, { path: string; is: Standing }>();

  /** What this page of this screen has shown, if anything. */
  standingOf(id: string, path: string): Standing | undefined {
    const s = this.standing.get(id);
    return s?.path === path ? s.is : undefined;
  }

  /** Whether a screen is on trial. */
  isOn(id: string): boolean {
    return this.trials.has(id);
  }

  /** Put a screen's page on trial; `late` is called if no answer comes in time. */
  start(id: string, trial: Trial, late: () => void): void {
    this.end(id);
    this.trials.set(id, { trial, timer: setTimeout(late, TRIAL_WAIT) });
  }

  /** A reading for a screen on trial: what it says, and the trial is over unless it has to wait. */
  hear(id: string, path: string, reading: Reading): 'waiting' | 'confirmed' | 'refuted' | 'none' {
    const on = this.trials.get(id);
    if (!on) return 'none';
    const result = trialResult(on.trial, reading);
    if (result === 'waiting') return result;
    this.end(id);
    this.standing.set(id, { path, is: result === 'confirmed' ? 'confirmed' : 'failed' });
    return result;
  }

  end(id: string): void {
    const on = this.trials.get(id);
    if (on) clearTimeout(on.timer);
    this.trials.delete(id);
  }

  /** A screen has a new page, or has left the board. */
  forget(id: string): void {
    this.end(id);
    this.standing.delete(id);
  }

  stop(): void {
    for (const id of [...this.trials.keys()]) this.end(id);
  }
}
