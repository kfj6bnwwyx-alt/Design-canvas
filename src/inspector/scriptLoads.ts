// When the page last loaded a script from its own origin. A dev server's hot update brings the changed module (Vite's
// `App.tsx?t=…`, webpack's `main.….hot-update.js`) into a page that stays as it is, which a page only drawing itself
// again never does; with the time the code changed, verification tells the two apart (shell/codeChanges.ts). Read from
// the browser's resource timing, so nothing of the page's is wrapped. A bundler that sends its updates' code down its
// own socket loads no script, and isn't heard.

type Entry = Pick<PerformanceResourceTiming, 'initiatorType' | 'name' | 'startTime'>;

export class ScriptLoads {
  private at: number | null = null;
  private observer: PerformanceObserver | null = null;

  constructor(private readonly win: Window & typeof globalThis = window) {}

  start(): void {
    if (this.observer || typeof this.win.PerformanceObserver !== 'function') return;
    try {
      this.observer = new this.win.PerformanceObserver((list) =>
        this.note(list.getEntries() as PerformanceResourceTiming[]),
      );
      this.observer.observe({ type: 'resource' });
    } catch {
      this.observer = null;
    }
  }

  stop(): void {
    this.observer?.disconnect();
    this.observer = null;
  }

  /** When the last one began to load, in ms since the epoch, or null when none has since this started. */
  lastAt(): number | null {
    this.note((this.observer?.takeRecords() ?? []) as PerformanceResourceTiming[]);
    return this.at;
  }

  private note(entries: readonly Entry[]): void {
    // Worked out from now rather than the page's `timeOrigin`, which falls behind the clock while the machine sleeps.
    const began = Date.now() - this.win.performance.now();
    for (const e of entries) {
      if (e.initiatorType !== 'script' || !this.isOwn(e.name)) continue;
      this.at = Math.max(this.at ?? 0, began + e.startTime);
    }
  }

  private isOwn(url: string): boolean {
    try {
      return new URL(url).origin === this.win.location.origin;
    } catch {
      return false;
    }
  }
}
