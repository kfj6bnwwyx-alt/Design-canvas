import { type Reading, type Trial, trialResult } from './fit.ts';

/** How long a trial waits for the page to answer the screen's resize, in ms; after it the page is taken as not tied. */
export const TRIAL_WAIT = 3000;

/**
 * The screens whose page was just taken to size itself to the window, each on trial (`Trial` in fit.ts), and the pages
 * that failed one, which aren't tried again while they stay the screen's page. Plain state, with its own timers.
 */
export class WindowTrials {
  private readonly trials = new Map<string, { trial: Trial; timer: ReturnType<typeof setTimeout> }>();
  private readonly failed = new Map<string, string>();

  /** Whether this page of this screen has failed a trial. */
  hasFailed(id: string, path: string): boolean {
    return this.failed.get(id) === path;
  }

  /** Put a screen's page on trial; `failed` is called if no answer comes in time. */
  start(id: string, trial: Trial, failed: () => void): void {
    this.end(id);
    this.trials.set(id, { trial, timer: setTimeout(failed, TRIAL_WAIT) });
  }

  /** A reading for a screen on trial: what it says, and the trial is over unless it has to wait. */
  hear(id: string, reading: Reading): 'waiting' | 'confirmed' | 'refuted' | 'none' {
    const on = this.trials.get(id);
    if (!on) return 'none';
    const result = trialResult(on.trial, reading);
    if (result !== 'waiting') this.end(id);
    return result;
  }

  /** The page failed: it is followed, and not tried again. */
  fail(id: string, path: string): void {
    this.end(id);
    this.failed.set(id, path);
  }

  end(id: string): void {
    const on = this.trials.get(id);
    if (on) clearTimeout(on.timer);
    this.trials.delete(id);
  }

  /** A screen has a new page, or has left the board. */
  forget(id: string): void {
    this.end(id);
    this.failed.delete(id);
  }

  stop(): void {
    for (const id of [...this.trials.keys()]) this.end(id);
  }
}
