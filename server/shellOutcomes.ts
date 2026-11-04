import type { OutcomeReport, ShellOutcome } from '../src/shared/outcome.ts';

/** A canvas that's gone quiet shouldn't hold Claude up for long, and building a variant only takes a few moments. */
const PATIENCE = 20_000;

/** Requests out to the open canvas, each waiting for it to say how it went. */
export class ShellOutcomes {
  private readonly waiting = new Map<string, (outcome: ShellOutcome | null) => void>();
  private seq = 0;

  constructor(private readonly patience = PATIENCE) {}

  /** A new request, and what comes of it: null if the canvas never said. */
  start(): { requestId: string; outcome: Promise<ShellOutcome | null> } {
    const requestId = `o${++this.seq}`;
    const outcome = new Promise<ShellOutcome | null>((resolve) => {
      const timer = setTimeout(() => this.finish(requestId, null), this.patience);
      timer.unref();
      this.waiting.set(requestId, (value) => {
        clearTimeout(timer);
        resolve(value);
      });
    });
    return { requestId, outcome };
  }

  /** The canvas's answer. Returns whether anything was waiting for it. */
  report({ requestId, ...outcome }: OutcomeReport): boolean {
    return this.finish(requestId, outcome);
  }

  private finish(requestId: string, outcome: ShellOutcome | null): boolean {
    const done = this.waiting.get(requestId);
    this.waiting.delete(requestId);
    done?.(outcome);
    return !!done;
  }
}
