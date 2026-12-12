import { describe, expect, it, vi } from 'vitest';
import { answerFrom } from './claude.ts';

describe('answerFrom', () => {
  it.each([['yes'], [1], [{}], [undefined]])('takes %j for a no', (allow) => {
    const answer = vi.fn(() => true);
    answerFrom({ answer }, { id: 'a1', allow });
    expect(answer).toHaveBeenCalledWith('a1', false, false);
  });

  it('takes true for a yes', () => {
    const answer = vi.fn(() => true);
    expect(answerFrom({ answer }, { id: 'a1', allow: true })).toEqual({ answered: true });
    expect(answer).toHaveBeenCalledWith('a1', true, false);
  });

  it('takes only a plain true as a yes for the run, and only with a yes', () => {
    const answer = vi.fn(() => true);
    answerFrom({ answer }, { id: 'a1', allow: true, forRun: true });
    expect(answer).toHaveBeenLastCalledWith('a1', true, true);
    answerFrom({ answer }, { id: 'a1', allow: true, forRun: 'yes' });
    expect(answer).toHaveBeenLastCalledWith('a1', true, false);
    answerFrom({ answer }, { id: 'a1', allow: false, forRun: true });
    expect(answer).toHaveBeenLastCalledWith('a1', false, false);
  });

  it('answers nothing without an id', () => {
    const answer = vi.fn(() => true);
    expect(answerFrom({ answer }, { allow: true })).toEqual({ answered: false });
    expect(answer).not.toHaveBeenCalled();
  });
});
