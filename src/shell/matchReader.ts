// Which screens are asked for their matches, and when: two at a time, since each may have to be woken, and one again
// only when what it said has changed, or it said nothing. What it hears is useMatchRows.ts's to keep.

import type { MatchesRead } from './matchReads.ts';

const AT_ONCE = 2;
/** How often a screen that says nothing is asked before it counts as silent. */
const TRIES = 3;

export interface Wanted {
  id: string;
  /** What its answer hangs on: another key is another question. */
  key: string;
}

export class MatchReader {
  private readonly asked = new Map<string, { key: string; tries: number }>();
  private readonly waiting = new Set<string>();
  private going = 0;
  private isOver = false;

  constructor(
    private readonly read: (id: string) => Promise<MatchesRead | null>,
    /** What a screen has, or null once it has stayed silent. */
    private readonly told: (id: string, read: MatchesRead | null) => void,
  ) {}

  /** The screens to have read now. One that isn't in `known`, which is those unless given, is forgotten. */
  want(screens: readonly Wanted[], known: ReadonlySet<string> = new Set(screens.map((s) => s.id))): void {
    for (const id of [...this.asked.keys()]) if (!known.has(id)) this.forget(id);
    for (const { id, key } of screens) {
      if (this.asked.get(id)?.key === key) continue;
      this.asked.set(id, { key, tries: 0 });
      this.waiting.add(id);
    }
    this.next();
  }

  stop(): void {
    this.isOver = true;
    this.waiting.clear();
  }

  private forget(id: string): void {
    this.asked.delete(id);
    this.waiting.delete(id);
  }

  private next(): void {
    for (const id of this.waiting) {
      if (this.going >= AT_ONCE) return;
      this.waiting.delete(id);
      this.going++;
      void this.ask(id).finally(() => {
        this.going--;
        this.next();
      });
    }
  }

  private async ask(id: string): Promise<void> {
    const at = this.asked.get(id);
    if (!at) return;
    const read = await this.read(id).catch(() => null);
    // Stopped, or asked something else since: this answers what nobody wants to know now.
    if (this.isOver || this.asked.get(id) !== at) return;
    at.tries++;
    if (!read && at.tries < TRIES) this.waiting.add(id);
    else this.told(id, read);
  }
}
