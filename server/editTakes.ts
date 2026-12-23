// Who is applying which sent edit. An edit is handed to whoever asks for it first, so a run started from the board and
// a session connected over MCP don't both change the source for it. Kept in memory: after a restart nothing is pending.

/** How long a take holds with nothing heard from whoever has it: as long as the panel waits before offering Send again. */
export const TAKE_LASTS = 10 * 60_000;

export interface Taker {
  id: string;
  /** What another is told has it. */
  name: string;
}

export interface Take {
  by: Taker;
  /** When it was taken, and when it was last heard from (ms since the epoch). */
  since: number;
  heard: number;
}

/** The run the canvas started: one at a time, so one taker, whose takes go when the run ends. */
export const RUN_TAKER: Taker = { id: 'run', name: 'the run started from the board' };

export class EditTakes {
  private readonly takes = new Map<string, Take>();

  constructor(private readonly now: () => number = Date.now) {}

  /** Someone else's take of this edit that still holds, if there is one. */
  heldFrom(id: string, asking: Taker): Take | undefined {
    const take = this.takes.get(id);
    if (!take || take.by.id === asking.id) return undefined;
    return this.now() - take.heard < TAKE_LASTS ? take : undefined;
  }

  /** Give an edit to whoever asks. Returns the take that stops it, or undefined when it's theirs now. */
  take(id: string, by: Taker): Take | undefined {
    const held = this.heldFrom(id, by);
    if (held) return held;
    const at = this.now();
    const mine = this.takes.get(id);
    this.takes.set(id, { by, since: mine?.by.id === by.id ? mine.since : at, heard: at });
    return undefined;
  }

  /** Whoever has these was heard from, so the rest of a long batch stays theirs. */
  heard(by: Taker): void {
    for (const take of this.takes.values()) if (take.by.id === by.id) take.heard = this.now();
  }

  release(id: string): void {
    this.takes.delete(id);
  }

  /** Whoever has these is done: what they didn't apply is free. */
  releaseAll(by: Taker): void {
    for (const [id, take] of this.takes) if (take.by.id === by.id) this.takes.delete(id);
  }
}
