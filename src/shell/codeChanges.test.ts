import { describe, expect, it } from 'vitest';
import { parseCodeChange } from '../shared/codeChange.ts';
import { CodeChanges, LOOP_QUIET, QUIET, quietOf } from './codeChanges.ts';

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

  it('waits 15 seconds, a pause long enough to read what was changed', () => {
    const code = new CodeChanges();
    code.note(at(3000));
    expect(code.settled(3000 + 14_999)).toBeNull();
    expect(code.settled(3000 + 15_000)).toBe(3000);
  });

  it('waits as long as it was made to, but in a loop as ever', () => {
    const code = new CodeChanges(quietOf('?rest-after=1&code-still=2000'));
    code.note(at(3000));
    expect(code.settled(4999)).toBeNull();
    expect(code.settled(5000)).toBe(3000);
    for (const search of ['', '?code-still=', '?code-still=soon', '?code-still=-5'])
      expect(quietOf(search)).toBe(QUIET);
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

describe('CodeChanges.settledIn', () => {
  const change = (t: number, count: number, files?: string[]) => ({ ...at(t), count, ...(files && { files }) });
  /** A page made from a.ts. */
  const ofA = (files?: string[]) => !files || files.includes('a.ts');

  it('is the last change that may show in the page, once all the code has been still', () => {
    const code = new CodeChanges();
    code.note(change(1000, 1, ['a.ts']));
    code.note(change(3000, 2, ['b.ts']));
    expect(code.settledIn(3000 + QUIET - 1, ofA)).toBeNull();
    expect(code.settledIn(3000 + QUIET, ofA)).toBe(1000);
    code.note(change(9000, 3));
    expect(code.settledIn(1e6, ofA)).toBe(9000);
  });

  it('is none for a page no change shows in', () => {
    const code = new CodeChanges();
    code.note(change(1000, 1, ['b.ts']));
    expect(code.settledIn(1e6, ofA)).toBeNull();
  });

  it('takes changes it missed, before it connected or since, as of any file', () => {
    const late = new CodeChanges();
    late.note(change(1000, 4, ['b.ts']));
    expect(late.settledIn(1e6, ofA)).toBe(1000);
    // Told again on connecting: heard already.
    late.note(change(1000, 4, ['b.ts']));
    late.note(change(2000, 5, ['b.ts']));
    expect(late.settledIn(1e6, ofA)).toBe(1000);
    late.note(change(5000, 7, ['b.ts']));
    expect(late.settledIn(1e6, ofA)).toBe(5000);
  });

  it('hears a canvas that was started again, whose count begins anew', () => {
    const code = new CodeChanges();
    code.note(change(1000, 1, ['b.ts']));
    code.note(change(2000, 2, ['b.ts']));
    code.note(change(5000, 1, ['a.ts']));
    expect(code.settledIn(1e6, ofA)).toBe(5000);
    code.note(change(9000, 2, ['a.ts']));
    expect(code.settledIn(1e6, ofA)).toBe(9000);
  });

  it('keeps one that comes after a later write', () => {
    const code = new CodeChanges();
    code.note(change(2000, 1, ['b.ts']));
    code.note(change(1900, 2, ['a.ts']));
    expect(code.settledIn(1e6, ofA)).toBe(1900);
    expect(code.settled(1e6)).toBe(2000);
  });
});

describe('CodeChanges.changedBetween', () => {
  const code = new CodeChanges();
  code.note({ from: 1000, at: 1200, count: 1 });
  code.note({ from: 9000, at: 9400, count: 2 });

  it('is a change after the one time and by the other, though the code changed again since', () => {
    expect(code.changedBetween(900, 1500)).toBe(true);
    expect(code.changedBetween(8000, 9100)).toBe(true);
  });

  it('is not a change from before, nor one still to come', () => {
    expect(code.changedBetween(1300, 5000)).toBe(false);
    expect(new CodeChanges().changedBetween(0, 1e6)).toBe(false);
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

it('reads its times from the server, with the files and the count where they are what they should be', () => {
  expect(parseCodeChange({ from: 1, at: 2, files: ['a.ts'], count: 3 })).toEqual({
    from: 1,
    at: 2,
    files: ['a.ts'],
    count: 3,
  });
  expect(parseCodeChange({ from: 1, at: 2, files: ['a', 4], count: 'x' })).toEqual({ from: 1, at: 2 });
  expect(parseCodeChange({ from: 1, at: 2, file: 'x' })).toEqual({ from: 1, at: 2 });
  expect(parseCodeChange({ from: '1', at: 2 })).toBeNull();
  expect(parseCodeChange(null)).toBeNull();
});

describe('CodeChanges.filesSince', () => {
  it('names each file written since, and says null where one may be missing', () => {
    const code = new CodeChanges();
    code.note({ ...at(1000), files: ['a.tsx'], count: 1 });
    code.note({ ...at(2000), files: ['b.tsx'], count: 2 });
    code.note({ ...at(3000), files: ['b.tsx', 'c.tsx'], count: 3 });
    expect(code.filesSince(2000)).toEqual(['b.tsx', 'c.tsx']);
    expect(code.filesSince(4000)).toEqual([]);
    code.note({ ...at(5000), count: 4 });
    expect(code.filesSince(4000)).toBeNull();
    // One this tab missed may have been of any file.
    code.note({ ...at(9000), files: ['d.tsx'], count: 6 });
    expect(code.filesSince(8000)).toBeNull();
    expect(code.filesSince(9500)).toEqual([]);
  });
});
