// The page's own data requests, noted for its last-seen snapshot (SPEC.md, "Last-seen snapshots"): an app whose API is
// down shows its own error banner while the dev server is up, and that mustn't replace a good snapshot. The browser's
// resource timing says what each `fetch` and XHR got (`responseStatus`), so the page's `fetch` is never wrapped. A request
// fails with a status of 500 or more, or with none at all (status 0: a network error, which the browser reports with an
// aborted request alike, so one cut short after more than `QUICK` is taken as the page's own doing). A failure stands
// until a request to the same address (its path, not its query) is answered. Only the app's own address counts, and
// those on this machine (its API on another port); a beacon or analytics call to another site never does.

/** What a request that ended with no answer at all may have taken to count: later is an abort, which looks the same. */
export const QUICK = 1000;

/** What of a resource timing entry is read. */
export interface RequestEntry {
  name: string;
  initiatorType: string;
  /** Absent where the browser gives none: such a request says nothing. */
  responseStatus?: number;
  /** How long it took, and when it ended in ms since the epoch. */
  duration: number;
  endedAt: number;
}

const DATA = new Set(['fetch', 'xmlhttprequest']);

/** Whether an address is the app's own, or on this machine. */
export function ownAddress(url: string, pageOrigin: string): boolean {
  try {
    const { origin, hostname, protocol } = new URL(url);
    if (!/^https?:$/.test(protocol)) return false;
    if (origin === pageOrigin) return true;
    return (
      hostname === 'localhost' || hostname.endsWith('.localhost') || hostname === '127.0.0.1' || hostname === '[::1]'
    );
  } catch {
    return false;
  }
}

/** The address a failure is held against: where it is, without its query or hash. */
export function addressKey(url: string): string {
  try {
    const { origin, pathname } = new URL(url);
    return origin + pathname;
  } catch {
    return url;
  }
}

/** `failed`, `answered` or null where it says nothing: not a data request, not ours, no status, or cut short. */
export function judge(entry: RequestEntry, pageOrigin: string): 'failed' | 'answered' | null {
  const status = entry.responseStatus;
  if (!DATA.has(entry.initiatorType) || typeof status !== 'number' || !ownAddress(entry.name, pageOrigin)) return null;
  if (status >= 500) return 'failed';
  if (status === 0) return entry.duration <= QUICK ? 'failed' : null;
  return 'answered';
}

export class RequestWatch {
  private readonly failures = new Map<string, number>();
  private lastAnswer = Number.NEGATIVE_INFINITY;
  private lastFailure = Number.NEGATIVE_INFINITY;

  constructor(private readonly origin: string) {}

  /** A request that ended. */
  note(entry: RequestEntry): void {
    const verdict = judge(entry, this.origin);
    if (!verdict) return;
    const key = addressKey(entry.name);
    if (verdict === 'failed') {
      this.failures.set(key, entry.endedAt);
      this.lastFailure = Math.max(this.lastFailure, entry.endedAt);
    } else {
      this.failures.delete(key);
      this.lastAnswer = Math.max(this.lastAnswer, entry.endedAt);
    }
  }

  /** A request of the page's own has failed since it loaded, and no later one to that address was answered. */
  failing(): boolean {
    return this.failures.size > 0;
  }

  /**
   * The page has had a request answered since `time` (ms since the epoch) and none failed since: what failed before
   * (while the app was down) is let go, so the page is no longer failing for it.
   */
  recoveredSince(time: number): boolean {
    if (this.lastAnswer < time || [...this.failures.values()].some((at) => at >= time)) return false;
    this.failures.clear();
    return true;
  }

  /** The page has made data requests of its own since `time`, answered or not. */
  madeSince(time: number): boolean {
    return this.lastAnswer >= time || this.lastFailure >= time;
  }
}

/** Watch the page's resource entries, buffered ones included; returns how to stop, or does nothing where there's no support. */
export function watchRequests(watch: RequestWatch, win: Window & typeof globalThis = window): () => void {
  if (typeof win.PerformanceObserver !== 'function') return () => {};
  try {
    const observer = new win.PerformanceObserver((list) => {
      for (const e of list.getEntries() as PerformanceResourceTiming[]) {
        watch.note({
          name: e.name,
          initiatorType: e.initiatorType,
          responseStatus: (e as { responseStatus?: number }).responseStatus,
          duration: e.duration,
          endedAt: win.performance.timeOrigin + e.responseEnd,
        });
      }
    });
    observer.observe({ type: 'resource', buffered: true });
    return () => observer.disconnect();
  } catch {
    return () => {};
  }
}
