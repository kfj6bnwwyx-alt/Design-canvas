import { describe, expect, it } from 'vitest';
import { departures, keptDepartures } from './departures.ts';
import { pageLoads } from './pageLoads.ts';

describe('departures', () => {
  it('counts a leave only once another page has loaded in the screen', () => {
    departures.note('f', ['e'], 100);
    expect(departures.lastWith('f', 'e')).toBeNull();
    pageLoads.note('f');
    expect(departures.lastWith('f', 'e')).toBe(100);
    expect(departures.lastWith('f', 'other')).toBeNull();
  });
});

describe('departures kept for the session', () => {
  it('are known to the tab after it reloads', () => {
    const held = new Map<string, string>();
    const storage = {
      getItem: (k: string) => held.get(k) ?? null,
      setItem: (k: string, v: string) => void held.set(k, v),
    };
    keptDepartures(() => storage).note('g', ['e'], 100);
    pageLoads.note('g');
    expect(keptDepartures(() => storage).lastWith('g', 'e')).toBe(100);
  });
});
