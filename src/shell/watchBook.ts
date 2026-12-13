// The watch kept on each screen's page (screenWatch.ts) and the timer that ends a question it hasn't answered. A watch
// that goes takes its page's taller window with it.

import { nudges } from './nudges.ts';
import { ScreenWatch } from './screenWatch.ts';

export interface WatchEntry {
  watch: ScreenWatch;
  timer?: ReturnType<typeof setTimeout>;
}

export class WatchBook {
  private readonly entries = new Map<string, WatchEntry>();

  /** A screen's watch, if it has one. */
  peek(id: string): WatchEntry | undefined {
    return this.entries.get(id);
  }

  /** A screen's watch, made on the first ask. */
  entry(id: string): WatchEntry {
    let w = this.entries.get(id);
    if (!w) {
      w = { watch: new ScreenWatch() };
      this.entries.set(id, w);
    }
    return w;
  }

  /** What a screen's page has shown is no more: its timer stops and its window goes back to its screen's. */
  drop(id: string): void {
    const w = this.entries.get(id);
    if (!w) return;
    clearTimeout(w.timer);
    this.entries.delete(id);
    nudges.set(id, 0);
  }

  /** Every screen's, as when the board goes. */
  dropAll(): void {
    for (const id of [...this.entries.keys()]) this.drop(id);
  }
}
