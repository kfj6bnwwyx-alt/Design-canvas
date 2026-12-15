import { describe, expect, it } from 'vitest';
import { parseOutcomeReport } from './outcome.ts';

describe('parseOutcomeReport', () => {
  it('reads a report that names only its request', () => {
    expect(parseOutcomeReport({ requestId: 'r1' })).toEqual({ requestId: 'r1' });
  });

  it('keeps an error, the selectors skipped and the id of what was made', () => {
    expect(parseOutcomeReport({ requestId: 'r1', error: 'no screen', skipped: ['.a', '.b'], id: 'line_1' })).toEqual({
      requestId: 'r1',
      error: 'no screen',
      skipped: ['.a', '.b'],
      id: 'line_1',
    });
  });

  it('drops what is not a string from the skipped list', () => {
    expect(parseOutcomeReport({ requestId: 'r1', skipped: ['.a', 3, null, '.b'] })?.skipped).toEqual(['.a', '.b']);
  });

  it('ignores fields of the wrong kind, and an id past 64 characters', () => {
    expect(parseOutcomeReport({ requestId: 'r1', error: 4, skipped: 'x', id: 'x'.repeat(65) })).toEqual({
      requestId: 'r1',
    });
    expect(parseOutcomeReport({ requestId: 'r1', id: 'x'.repeat(64) })?.id).toHaveLength(64);
  });

  it('keeps where an added screen ended up, as a path on the app and names, and nothing else of it', () => {
    const moved = { page: '/orders', sharedWith: ['Laptop', 3, 'x'.repeat(101)] };
    expect(parseOutcomeReport({ requestId: 'r1', movedTo: moved })?.movedTo).toEqual({
      page: '/orders',
      sharedWith: ['Laptop'],
    });
    for (const bad of [{ page: '//elsewhere.test/x', sharedWith: [] }, { page: '/a' }, 'x', null]) {
      expect(parseOutcomeReport({ requestId: 'r1', movedTo: bad })).toEqual({ requestId: 'r1' });
    }
  });

  it('is nothing without a request id, or from something that is not an object', () => {
    expect(parseOutcomeReport({ error: 'x' })).toBeNull();
    expect(parseOutcomeReport({ requestId: 7 })).toBeNull();
    expect(parseOutcomeReport(null)).toBeNull();
    expect(parseOutcomeReport('r1')).toBeNull();
  });

  it('needs a request id', () => {
    expect(parseOutcomeReport({ existed: true })).toBeNull();
    expect(parseOutcomeReport('x')).toBeNull();
  });

  it('keeps what the canvas said, and only what is well formed', () => {
    expect(parseOutcomeReport({ requestId: 'o1', existed: true, id: 'a', skipped: ['x', 2] })).toEqual({
      requestId: 'o1',
      existed: true,
      id: 'a',
      skipped: ['x'],
    });
    expect(parseOutcomeReport({ requestId: 'o1', existed: 'yes', error: 5 })).toEqual({ requestId: 'o1' });
  });
});

describe('parseOutcomeReport placedAt', () => {
  it('keeps where a note went, when it is a pair of numbers', () => {
    expect(parseOutcomeReport({ requestId: 'o1', id: 'n', placedAt: { x: 10, y: -4 } })).toEqual({
      requestId: 'o1',
      id: 'n',
      placedAt: { x: 10, y: -4 },
    });
    expect(parseOutcomeReport({ requestId: 'o1', placedAt: { x: 'a', y: 1 } })).toEqual({ requestId: 'o1' });
    expect(parseOutcomeReport({ requestId: 'o1', placedAt: 3 })).toEqual({ requestId: 'o1' });
  });
});
