import { describe, expect, it } from 'vitest';
import { parseTurns } from './claude.ts';
import { EFFORTS, MODELS, parseRanWith, parseRunChoice } from './runChoice.ts';

describe('parseRunChoice', () => {
  it('takes each model and effort it offers, and nothing said or "default" as no flag', () => {
    for (const model of MODELS) expect(parseRunChoice({ model })).toEqual({ model });
    for (const effort of EFFORTS) expect(parseRunChoice({ effort })).toEqual({ effort });
    expect(parseRunChoice({ model: 'haiku', effort: 'low' })).toEqual({ model: 'haiku', effort: 'low' });
    expect(parseRunChoice(undefined)).toEqual({});
    expect(parseRunChoice({ model: 'default', effort: 'default' })).toEqual({});
  });

  it.each([
    [{ model: 'nonsense' }],
    [{ model: 'claude-opus-5-5' }],
    [{ model: '--dangerously-skip-permissions' }],
    [{ model: 'opus --resume x' }],
    [{ model: ['opus'] }],
    [{ model: null }],
    [{ model: 'opus', effort: 'highest' }],
    [{ effort: 3 }],
    [{ effort: 'toString' }],
    ['opus'],
    [null],
    [[]],
  ])('refuses %j whole', (choice) => {
    expect(parseRunChoice(choice)).toBeNull();
  });
});

describe('parseRanWith', () => {
  it('keeps a model’s name and a known effort, and is nothing for anything else', () => {
    expect(parseRanWith({ model: 'claude-opus-5-5[1m]', effort: 'max' })).toEqual({
      model: 'claude-opus-5-5[1m]',
      effort: 'max',
    });
    expect(parseRanWith({ model: 'a name, with words', effort: 'huge' })).toBeUndefined();
    expect(parseRanWith({ model: 'x'.repeat(201) })).toBeUndefined();
    expect(parseRanWith('opus')).toBeUndefined();
  });

  it('comes back with a saved turn', () => {
    const turn = { id: 'r1', prompt: 'x', status: 'done', parts: [], ran: { model: 'claude-opus-5-5' } };
    expect(parseTurns([turn])).toEqual([turn]);
    expect(parseTurns([{ ...turn, ran: { model: 1 } }])[0].ran).toBeUndefined();
  });
});
