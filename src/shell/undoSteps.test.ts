import { describe, expect, it, vi } from 'vitest';
import { tokensInSteps } from './undoSteps.ts';

describe('the Tokens panel’s changes', () => {
  const made = () => {
    const done: string[] = [];
    const history = {
      changing: (subject: string) => done.push(`changing ${subject}`),
      checkpoint: () => done.push('checkpoint'),
    };
    const tokens = {
      set: vi.fn((_name: string, _value: string) => {
        done.push('set');
        return null;
      }),
      reset: vi.fn((_name: string) => {
        done.push('reset');
      }),
      add: vi.fn(async (_name: string, _value: string) => {
        done.push('add');
        return null;
      }),
    };
    return { done, wrapped: tokensInSteps(tokens, history) };
  };

  it('says which token is changed before changing it', () => {
    const { done, wrapped } = made();
    wrapped.set('--brand', 'red');
    expect(done).toEqual(['changing token --brand', 'set']);
  });

  it('ends the step before a token is reset or added', async () => {
    const { done, wrapped } = made();
    wrapped.reset('--brand');
    await wrapped.add('--clay', 'red');
    expect(done).toEqual(['checkpoint', 'reset', 'checkpoint', 'add']);
  });
});
