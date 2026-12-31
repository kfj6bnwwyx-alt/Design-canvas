import { describe, expect, it } from 'vitest';
import { afterReload, failureReason, loadsOf, type Pages, toReload } from './reloadForCheck.ts';

function pages(loads: Record<string, number>, using: string[] = [], styles: Record<string, number> = {}): Pages {
  return {
    loads: (id) => loads[id] ?? 0,
    styles: (id) => styles[id] ?? 0,
    inUse: (id) => using.includes(id),
    reload: () => {},
  };
}
const found = (...frameIds: string[]) => frameIds.map((frameId) => ({ frameId, problem: 'x' }));

describe('toReload', () => {
  it('reloads a screen whose page has not loaded since the check began', () => {
    const p = pages({ a: 2 });
    expect(toReload(found('a'), loadsOf(['a'], p), p)).toEqual({ reload: ['a'], kept: [], updated: [], hot: [] });
  });

  it('leaves alone a page that loaded again: it had its chance to show the change', () => {
    const since = loadsOf(['a'], pages({ a: 2 }));
    expect(toReload(found('a'), since, pages({ a: 3 }))).toEqual({ reload: [], kept: [], updated: [], hot: [] });
  });

  it('keeps a screen someone is using from being reloaded, and says so', () => {
    const p = pages({ a: 1, b: 1 }, ['b']);
    expect(toReload(found('a', 'b', 'a'), loadsOf(['a', 'b'], p), p)).toEqual({
      reload: ['a'],
      kept: ['b'],
      updated: [],
      hot: [],
    });
  });

  it('only looks at screens with something wrong', () => {
    const p = pages({ a: 1, b: 1 });
    expect(toReload(found('b'), loadsOf(['a', 'b'], p), p).reload).toEqual(['b']);
  });
});

describe('toReload with a stylesheet swapped by an update', () => {
  it('leaves alone a page whose styles changed since the check began: it had its chance, and says so', () => {
    const since = loadsOf(['a'], pages({ a: 2 }, [], { a: 1 }));
    expect(toReload(found('a'), since, pages({ a: 2 }, [], { a: 2 }))).toEqual({
      reload: [],
      kept: [],
      updated: ['a'],
      hot: [],
    });
  });

  it('still reloads a page whose styles changed before the check began', () => {
    const p = pages({ a: 2 }, [], { a: 5 });
    expect(toReload(found('a'), loadsOf(['a'], p), p)).toEqual({ reload: ['a'], kept: [], updated: [], hot: [] });
  });

  it('calls a page that loaded again loaded, not updated', () => {
    const since = loadsOf(['a'], pages({ a: 2 }));
    expect(toReload(found('a'), since, pages({ a: 3 }, [], { a: 1 })).updated).toEqual([]);
  });

  it('takes a page that was not asked about styles as before', () => {
    const p: Pages = { loads: () => 1, inUse: () => false, reload: () => {} };
    expect(toReload(found('a'), loadsOf(['a'], p), p)).toEqual({ reload: ['a'], kept: [], updated: [], hot: [] });
  });
});

describe('afterReload', () => {
  it('stops two seconds after the page has loaded, not before', () => {
    let clock = 0;
    const loads = { a: 1 };
    const p = pages(loads);
    const done = afterReload(['a'], loadsOf(['a'], p), p, () => clock);
    clock = 3000;
    expect(done()).toBe(false);
    loads.a = 2;
    clock = 3500;
    expect(done()).toBe(false);
    clock = 5400;
    expect(done()).toBe(false);
    clock = 5500;
    expect(done()).toBe(true);
  });

  it('gives up on a page that never loads', () => {
    let clock = 0;
    const p = pages({ a: 1 });
    const done = afterReload(['a'], loadsOf(['a'], p), p, () => clock);
    clock = 8000;
    expect(done()).toBe(false);
    clock = 8001;
    expect(done()).toBe(true);
  });

  it('waits for every reloaded screen', () => {
    let clock = 0;
    const loads = { a: 1, b: 1 };
    const p = pages(loads);
    const done = afterReload(['a', 'b'], loadsOf(['a', 'b'], p), p, () => clock);
    loads.a = 2;
    clock = 5000;
    expect(done()).toBe(false);
    loads.b = 2;
    clock = 5001;
    expect(done()).toBe(false);
    clock = 7001;
    expect(done()).toBe(true);
  });
});

describe('failureReason', () => {
  const problems = ['padding-top: wanted 14px, got 12px'];

  it('is just the differences when the page loaded by itself', () => {
    expect(failureReason(problems, { reloaded: false, kept: false })).toBe('padding-top: wanted 14px, got 12px');
  });

  it('says plainly that the page was reloaded and still shows the old value', () => {
    expect(failureReason(problems, { reloaded: true, kept: false })).toBe(
      'padding-top: wanted 14px, got 12px (the page was reloaded after the apply and still shows this)',
    );
  });

  it('says the page took an update and still shows this', () => {
    expect(failureReason(problems, { reloaded: false, kept: false, updated: true })).toBe(
      'padding-top: wanted 14px, got 12px (the page took a stylesheet update after the apply and still shows this)',
    );
  });

  it('says the page did not reload when it was left alone', () => {
    expect(failureReason(problems, { reloaded: false, kept: true })).toMatch(
      /^padding-top: wanted 14px, got 12px \(the page hasn't reloaded since the apply, and wasn't reloaded for the check because someone is using it/,
    );
  });
});

describe('toReload with a hot update of the code', () => {
  const p = (took: boolean): Pages => ({ ...pages({ a: 1 }), tookUpdate: (_id, since) => took && since === 500 });

  it('leaves alone a page that took one since the edit was sent, and says so', () => {
    expect(toReload(found('a'), loadsOf(['a'], p(true)), p(true), 500)).toEqual({
      reload: [],
      kept: [],
      updated: [],
      hot: ['a'],
    });
    expect(failureReason(['x'], { reloaded: false, kept: false, hot: true })).toBe(
      'x (the page took a hot update of the code after the edit was sent and still shows this)',
    );
  });

  it('reloads one that took none, and one whose edit has no time of sending', () => {
    expect(toReload(found('a'), loadsOf(['a'], p(false)), p(false), 500).reload).toEqual(['a']);
    expect(toReload(found('a'), loadsOf(['a'], p(true)), p(true)).reload).toEqual(['a']);
  });
});
