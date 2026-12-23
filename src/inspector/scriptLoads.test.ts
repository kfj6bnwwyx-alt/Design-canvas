import { afterEach, describe, expect, it, vi } from 'vitest';
import { ScriptLoads } from './scriptLoads.ts';

afterEach(() => vi.useRealTimers());

const entry = (name: string, startTime: number, initiatorType = 'script') => ({ name, startTime, initiatorType });

/** A page 2 s old at 10 s on the clock, whose browser has these entries to give. */
function page(entries: ReturnType<typeof entry>[]) {
  vi.useFakeTimers({ now: 10_000 });
  class Observer {
    observe() {}
    disconnect() {}
    takeRecords() {
      return entries.splice(0);
    }
  }
  const win = {
    PerformanceObserver: Observer,
    performance: { now: () => 2000 },
    location: { origin: 'http://localhost:4401' },
  };
  const loads = new ScriptLoads(win as never);
  loads.start();
  return loads;
}

describe('ScriptLoads', () => {
  it('says when the page last loaded a script of its own, by the clock', () => {
    const loads = page([
      entry('http://localhost:4401/src/App.tsx?t=1', 1500),
      entry('http://localhost:4401/src/b.tsx?t=1', 1200),
    ]);
    expect(loads.lastAt()).toBe(9500);
    expect(loads.lastAt()).toBe(9500);
  });

  it('counts nothing but scripts, and none from another site', () => {
    const loads = page([
      entry('http://localhost:4401/api/orders', 1500, 'fetch'),
      entry('https://ads.example.com/a.js', 1600),
      entry('not an address', 1600),
    ]);
    expect(loads.lastAt()).toBeNull();
  });
});
