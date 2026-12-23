import { describe, expect, it } from 'vitest';
import { departures } from './departures.ts';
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
