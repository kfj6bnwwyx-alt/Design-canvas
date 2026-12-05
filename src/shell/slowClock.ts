// One slow clock for everything on the board that says how long ago something was ("Last seen 3 min ago"), so those
// words move on by themselves without a timer for each of them. For `useSyncExternalStore`: `now` stays the same
// between ticks.

export class SlowClock {
  private at = Date.now();
  private timer: ReturnType<typeof setInterval> | null = null;
  private readonly listeners = new Set<() => void>();

  constructor(private readonly every: number) {}

  now = (): number => this.at;

  subscribe = (listener: () => void): (() => void) => {
    if (!this.listeners.size) this.at = Date.now();
    this.listeners.add(listener);
    this.timer ??= setInterval(this.tick, this.every);
    return () => {
      this.listeners.delete(listener);
      if (this.listeners.size || !this.timer) return;
      clearInterval(this.timer);
      this.timer = null;
    };
  };

  private tick = (): void => {
    this.at = Date.now();
    for (const listener of this.listeners) listener();
  };
}

/** The board's: often enough for "min ago". */
export const boardClock = new SlowClock(30_000);
