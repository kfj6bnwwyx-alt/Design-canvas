import { describe, expect, it } from 'vitest';
import { saidOutcome } from './goneSay.ts';

describe('what the person said of an element that is gone', () => {
  it('verifies an edit removed on purpose, and fails one that went wrong, each saying who said so', () => {
    expect(saidOutcome('removed')).toMatchObject({ status: 'verified' });
    expect(saidOutcome('broken')).toMatchObject({ status: 'failed' });
    expect(saidOutcome('removed').reason).toContain('as you said');
    expect(saidOutcome('broken').reason).toContain('as you said');
  });
});
