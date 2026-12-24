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

/** What a run's taker id starts with, which no session's may (`takerOf` in mcp.ts). */
const RUN_PREFIX = 'run:';

/** A run the canvas started, by its turn: each is a taker of its own, whose takes go when that run ends. */
export const runTaker = (turn: string): Taker => ({
  id: `${RUN_PREFIX}${turn}`,
  name: 'the run started from the board',
});

/** The turn a run's taker is for; undefined for a session. */
export const turnOf = (id: string): string | undefined => (isRunTaker(id) ? id.slice(RUN_PREFIX.length) : undefined);

/** Whether this is the id of a run the canvas started, whichever, rather than a connected session's. */
export const isRunTaker = (id: string): boolean => id.startsWith(RUN_PREFIX);

export class EditTakes {
  private readonly takes = new Map<string, Take>();
  /** Hears each change to who has what, and each sign of life from a holder. */
  private changed: () => void = () => {};

  constructor(private readonly now: () => number = Date.now) {}

  onChange(hear: () => void): void {
    this.changed = hear;
  }

  /** Who has each of these that's taken and still holds, and until when. */
  holders(ids: string[]): { id: string; by: Taker; until: number }[] {
    const at = this.now();
    return ids.flatMap((id) => {
      const take = this.takes.get(id);
      return take && at - take.heard < TAKE_LASTS ? [{ id, by: take.by, until: take.heard + TAKE_LASTS }] : [];
    });
  }

  /**
   * A session that reconnected says which it was (the code `get_pending_edits` gave it): what that one took is its own.
   * A run's takes are nobody else's to claim.
   */
  resume(code: string, as: Taker): void {
    if (isRunTaker(code) || isRunTaker(as.id)) return;
    for (const take of this.takes.values()) if (take.by.id === code) take.by = as;
    this.changed();
  }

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
    this.changed();
    return undefined;
  }

  /** Whoever has these was heard from, so the rest of a long batch stays theirs. */
  heard(by: Taker): void {
    let any = false;
    for (const take of this.takes.values()) {
      if (take.by.id !== by.id) continue;
      take.heard = this.now();
      any = true;
    }
    if (any) this.changed();
  }

  release(id: string): void {
    if (this.takes.delete(id)) this.changed();
  }

  /** Whoever has these is done: what they didn't apply is free. */
  releaseAll(by: Taker): void {
    for (const [id, take] of this.takes) if (take.by.id === by.id) this.release(id);
  }
}
