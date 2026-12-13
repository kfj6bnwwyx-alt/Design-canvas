import { describe, expect, it } from 'vitest';
import type { ActivityEvent } from '../shared/activity.ts';
import { withHeard } from './activityMerge.ts';

const event = (at: string, edit: string) =>
  ({
    at,
    who: 'you',
    event: 'sent',
    edit,
    page: '/',
    selector: 'h1',
    text: '',
    changes: [],
  }) as unknown as ActivityEvent;

describe('withHeard', () => {
  const a = event('2026-01-01T00:00:00Z', 'a');
  const b = event('2026-01-01T00:00:01Z', 'b');
  const c = event('2026-01-01T00:00:02Z', 'c');

  it('keeps an event heard while the load was on its way that the load does not carry', () => {
    expect(withHeard([a, b], [c], 100)).toEqual([a, b, c]);
  });

  it('does not repeat an event the load already carries', () => {
    expect(withHeard([a, b], [{ ...b }], 100)).toEqual([a, b]);
  });

  it('is the load alone when nothing was heard, and the heard alone when the load is empty', () => {
    expect(withHeard([a], [], 100)).toEqual([a]);
    expect(withHeard([], [c], 100)).toEqual([c]);
  });

  it('keeps the last ones when there are more than are shown', () => {
    expect(withHeard([a, b], [c], 2)).toEqual([b, c]);
  });
});
