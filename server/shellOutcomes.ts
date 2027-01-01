import type { OutcomeReport, ShellOutcome } from '../src/shared/outcome.ts';

/** A canvas that's gone quiet shouldn't hold Claude up for long, and building a variant only takes a few moments. */
const PATIENCE = 20_000;

/** How long a tab other than the preferred one waits for the preferred one to claim: it may be hidden and slow. */
const CLAIM_GRACE = 1000;

/** A request no tab has taken, and the claims from tabs that wait for the preferred tab's. */
interface Unclaimed {
  parked: { tab: string; resolve: (won: boolean) => void }[];
  timer?: NodeJS.Timeout;
  /** A tab took it. */
  won?: true;
}

/** Requests out to the open canvas, each waiting for it to say how it went. */
export class ShellOutcomes {
  private readonly waiting = new Map<string, (outcome: ShellOutcome | null) => void>();
  /** Requests no tab has taken yet: each open tab hears every request, and only one may act on it. */
  private readonly unclaimed = new Map<string, Unclaimed>();
  /** The tab that won the last claim: while it is connected it gets what Claude asks next, so a run lands in one tab. */
  private preferred: string | null = null;
  private seq = 0;

  constructor(
    private readonly patience = PATIENCE,
    /** Whether a tab still has its events connection open. */
    private readonly isConnected: (tab: string) => boolean = () => true,
    private readonly grace = CLAIM_GRACE,
  ) {}

  /** A new request, what comes of it (null if the canvas never said), and whether a tab took it, answered or not. */
  start(patience = this.patience): {
    requestId: string;
    outcome: Promise<ShellOutcome | null>;
    taken: () => boolean;
  } {
    const requestId = `o${++this.seq}`;
    const request: Unclaimed = { parked: [] };
    const outcome = new Promise<ShellOutcome | null>((resolve) => {
      const timer = setTimeout(() => this.finish(requestId, null), patience);
      timer.unref();
      this.unclaimed.set(requestId, request);
      this.waiting.set(requestId, (value) => {
        clearTimeout(timer);
        resolve(value);
      });
    });
    return { requestId, outcome, taken: () => request.won === true };
  }

  /**
   * Take a request for a tab: true for the one that may act on it and answer it, once. The preferred tab (the last to
   * win), or any tab when there is none or it has gone, wins at once; another waits up to the grace for the preferred
   * one to claim, one timer for the request, and wins if it doesn't.
   */
  claim(requestId: string, tab: string): Promise<boolean> {
    const request = this.unclaimed.get(requestId);
    if (!request || !this.waiting.has(requestId)) return Promise.resolve(false);
    if (this.preferred === null || this.preferred === tab || !this.isConnected(this.preferred)) {
      return Promise.resolve(this.award(requestId, request, tab));
    }
    return new Promise((resolve) => {
      request.parked.push({ tab, resolve });
      request.timer ??= setTimeout(() => this.expire(requestId), this.grace);
      request.timer.unref();
    });
  }

  private award(requestId: string, request: Unclaimed, tab: string): true {
    this.settle(requestId, request);
    request.won = true;
    this.preferred = tab;
    return true;
  }

  /** The grace has run out: the first tab that waited takes the request. */
  private expire(requestId: string): void {
    const request = this.unclaimed.get(requestId);
    const first = request?.parked.shift();
    if (!request || !first) return;
    first.resolve(this.award(requestId, request, first.tab));
  }

  /** The request is taken or over: nothing waits on it, and every claim still parked loses. */
  private settle(requestId: string, request: Unclaimed): void {
    this.unclaimed.delete(requestId);
    clearTimeout(request.timer);
    for (const p of request.parked.splice(0)) p.resolve(false);
  }

  /** The canvas's answer. Returns whether anything was waiting for it. */
  report({ requestId, ...outcome }: OutcomeReport): boolean {
    return this.finish(requestId, outcome);
  }

  private finish(requestId: string, outcome: ShellOutcome | null): boolean {
    const done = this.waiting.get(requestId);
    this.waiting.delete(requestId);
    const request = this.unclaimed.get(requestId);
    if (request) this.settle(requestId, request);
    done?.(outcome);
    return !!done;
  }
}
