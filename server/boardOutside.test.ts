import { describe, expect, it } from 'vitest';
import { lookAtBoardFile, restamped } from './boardOutside.ts';

describe('lookAtBoardFile', () => {
  it('knows the canvas own text', () => {
    expect(lookAtBoardFile('{"a":1}', '{"a":1}')).toEqual({ kind: 'same' });
    expect(lookAtBoardFile(null, null)).toEqual({ kind: 'same' });
  });

  it('reads another text as a changed board', () => {
    expect(lookAtBoardFile('{"a":1}', '{"a":2}')).toEqual({ kind: 'changed', board: { a: 2 } });
    expect(lookAtBoardFile(null, '{"a":2}')).toEqual({ kind: 'changed', board: { a: 2 } });
  });

  it('knows the same board in other formatting, or with the keys in another order', () => {
    expect(lookAtBoardFile('{"a":1,"b":[1,2]}', '{\n  "b": [1, 2],\n  "a": 1\n}\n')).toEqual({ kind: 'same' });
    expect(lookAtBoardFile('{"a":1,"b":[1,2]}', '{"a":1,"b":[2,1]}')).toHaveProperty('kind', 'changed');
  });

  it('says a removed file is gone, not a board', () => {
    expect(lookAtBoardFile('{"a":1}', null)).toEqual({ kind: 'gone' });
  });

  it('leaves text that is not a board object alone', () => {
    expect(lookAtBoardFile('{"a":1}', '<<<<<<< HEAD\n{')).toEqual({ kind: 'unreadable' });
    expect(lookAtBoardFile('{"a":1}', '[1]')).toEqual({ kind: 'unreadable' });
    expect(lookAtBoardFile('{"a":1}', '3')).toEqual({ kind: 'unreadable' });
  });

  it('leaves a board from a newer canvas alone, as one it cannot read', () => {
    expect(lookAtBoardFile('{"a":1}', '{"version":99}')).toEqual({ kind: 'unreadable' });
    expect(lookAtBoardFile('{"a":1}', '{"version":2,"a":2}')).toHaveProperty('kind', 'changed');
  });
});

describe('restamped', () => {
  it('stamps later than the stamp before, even with a clock that is behind', () => {
    expect(restamped({ a: 1, savedAt: 5 }, 100, 50)).toEqual({ a: 1, savedAt: 101 });
    expect(restamped({ a: 1 }, 100, 500)).toEqual({ a: 1, savedAt: 500 });
    expect(restamped({ a: 1 }, null, 7)).toEqual({ a: 1, savedAt: 7 });
  });
});
