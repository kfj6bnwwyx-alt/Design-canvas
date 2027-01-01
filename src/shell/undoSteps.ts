// What a person changes apart from an element's fields, each made a step of undo's own.
import type { TokensApi } from './useTokens.ts';
import type { UndoApi } from './useUndo.ts';

/** `act`, with `first` done before it. */
export const after =
  <A extends unknown[], R>(first: () => void, act: (...args: A) => R) =>
  (...args: A): R => {
    first();
    return act(...args);
  };

/** The Tokens panel's changes: a token's values join as one step; another token, a reset or a new one doesn't. */
export function tokensInSteps<T extends Pick<TokensApi, 'set' | 'reset' | 'add'>>(
  tokens: T,
  history: Pick<UndoApi, 'changing' | 'checkpoint'>,
): T {
  return {
    ...tokens,
    set: (name: string, value: string) => {
      history.changing(`token ${name}`);
      return tokens.set(name, value);
    },
    reset: after(history.checkpoint, tokens.reset),
    add: after(history.checkpoint, tokens.add),
  };
}
