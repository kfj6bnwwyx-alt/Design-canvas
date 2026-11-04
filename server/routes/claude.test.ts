import { describe, expect, it, vi } from 'vitest';
import { answerFrom } from './claude.ts';

describe('answerFrom', () => {
  it.each([['yes'], [1], [{}], [undefined]])('takes %j for a no', (allow) => {
    const answer = vi.fn(() => true);
    answerFrom({ answer }, { id: 'a1', allow });
    expect(answer).toHaveBeenCalledWith('a1', false);
  });

  it('takes true for a yes', () => {
    const answer = vi.fn(() => true);
    expect(answerFrom({ answer }, { id: 'a1', allow: true })).toEqual({ answered: true });
    expect(answer).toHaveBeenCalledWith('a1', true);
  });

  it('answers nothing without an id', () => {
    const answer = vi.fn(() => true);
    expect(answerFrom({ answer }, { allow: true })).toEqual({ answered: false });
    expect(answer).not.toHaveBeenCalled();
  });
});
