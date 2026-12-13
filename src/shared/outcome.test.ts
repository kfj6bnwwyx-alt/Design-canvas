import { describe, expect, it } from 'vitest';
import { parseOutcomeReport } from './outcome.ts';

describe('parseOutcomeReport', () => {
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
