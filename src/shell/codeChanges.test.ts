import { describe, expect, it } from 'vitest';
import { parseCodeChange } from '../shared/codeChange.ts';
import { CodeChanges, LOOP_QUIET, QUIET } from './codeChanges.ts';

const at = (t: number) => ({ from: t, at: t });

describe('CodeChanges.settled', () => {
  it('gives the last change once the code has been still for a while', () => {
    const code = new CodeChanges();
    expect(code.settled(1e6)).toBeNull();
    code.note(at(1000));
    code.note(at(3000));
    expect(code.settled(3000 + QUIET - 1)).toBeNull();
    expect(code.settled(3000 + QUIET)).toBe(3000);
  });

  it('is not moved back by the last change told again on connecting', () => {
    const code = new CodeChanges();
    code.note(at(3000));
    code.note(at(1000));
    expect(code.settled(1e6)).toBe(3000);
  });

  it('waits longer when loading the pages is what keeps changing the files, until a change comes by itself', () => {
    const code = new CodeChanges();
    let now = 0;
    for (let i = 0; i < 3; i++) {
      now += 10_000;
      code.woke(now);
      // Two files written for one waking count once.
      code.note(at(now + 500));
      code.note(at(now + 900));
    }
    const last = now + 900;
    expect(code.settled(last + QUIET)).toBeNull();
    expect(code.settled(last + LOOP_QUIET)).toBe(last);
    code.note(at(last + 30_000));
    expect(code.settled(last + 30_000 + QUIET)).toBe(last + 30_000);
  });
});

describe('CodeChanges.tookUpdate', () => {
  const code = new CodeChanges();
  code.note({ from: 5000, at: 5400 });

  it('is a script loaded after the code changed, the code having changed since the edit was sent', () => {
    expect(code.tookUpdate(5040, 4000)).toBe(true);
  });

  it('is not a page that loaded no script, or only before the change', () => {
    expect(code.tookUpdate(null, 4000)).toBe(false);
    expect(code.tookUpdate(3000, 4000)).toBe(false);
  });

  it('is not a change of code from before the edit was sent, nor known with no change heard', () => {
    expect(code.tookUpdate(5040, 6000)).toBe(false);
    expect(new CodeChanges().tookUpdate(5040, 0)).toBe(false);
  });
});

it('reads only two times from the server', () => {
  expect(parseCodeChange({ from: 1, at: 2, file: 'x' })).toEqual({ from: 1, at: 2 });
  expect(parseCodeChange({ from: '1', at: 2 })).toBeNull();
  expect(parseCodeChange(null)).toBeNull();
});
