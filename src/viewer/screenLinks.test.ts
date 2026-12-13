import { describe, expect, it, vi } from 'vitest';
import { LoadWatch, linked, readScreenMessage, unlinked, withBare, withoutBare } from './screenLinks.ts';

const win = {} as Window;
const screenOf = (w: MessageEventSource | null) => (w === win ? 'f_a' : null);
const originOf = (screen: string) => (screen === 'f_a' ? 'https://site.test' : null);
const ORIGIN = 'https://site.test';

describe('readScreenMessage', () => {
  it('reads a message from a screen’s window on the canvas channel', () => {
    const got = readScreenMessage(
      { data: { channel: 'canvas', type: 'pan-by', dx: 1, dy: 2 }, source: win, origin: ORIGIN },
      screenOf,
      originOf,
    );
    expect(got).toEqual({ screen: 'f_a', msg: { channel: 'canvas', type: 'pan-by', dx: 1, dy: 2 } });
  });

  it('ignores a window that isn’t a screen’s, whatever origin it claims', () => {
    expect(
      readScreenMessage(
        { data: { channel: 'canvas', type: 'hello' }, source: {} as Window, origin: ORIGIN },
        screenOf,
        originOf,
      ),
    ).toBeNull();
  });

  it('ignores a screen’s window when the message comes from another origin than its page’s', () => {
    const hello = { channel: 'canvas', type: 'hello' };
    expect(
      readScreenMessage({ data: hello, source: win, origin: 'https://elsewhere.test' }, screenOf, originOf),
    ).toBeNull();
    expect(readScreenMessage({ data: hello, source: win, origin: 'null' }, screenOf, originOf)).toBeNull();
    const none = (_screen: string) => null;
    expect(readScreenMessage({ data: hello, source: win, origin: 'null' }, screenOf, none)).toBeNull();
  });

  it('ignores other channels, malformed messages and what the inspector that only reads never sends', () => {
    expect(readScreenMessage({ data: { type: 'hello' }, source: win, origin: ORIGIN }, screenOf, originOf)).toBeNull();
    expect(
      readScreenMessage(
        { data: { channel: 'canvas', type: 'pan-by', dx: 'x', dy: 2 }, source: win, origin: ORIGIN },
        screenOf,
        originOf,
      ),
    ).toBeNull();
    expect(
      readScreenMessage(
        { data: { channel: 'canvas', type: 'draft-text', path: [0], text: '', html: '' }, source: win, origin: ORIGIN },
        screenOf,
        originOf,
      ),
    ).toBeNull();
    expect(
      readScreenMessage(
        { data: { channel: 'canvas', type: 'shortcut', action: 'rm -rf' }, source: win, origin: ORIGIN },
        screenOf,
        originOf,
      ),
    ).toBeNull();
  });
});

describe('links', () => {
  it('links a screen at an address and lets go of it, changing nothing when nothing changes', () => {
    const one = linked({}, 'f_a', 'https://x.test/');
    expect(one).toEqual({ f_a: 'https://x.test/' });
    expect(linked(one, 'f_a', 'https://x.test/')).toBe(one);
    expect(unlinked(one, 'f_a')).toEqual({});
    expect(unlinked(one, 'f_b')).toBe(one);
    // A screen's id is a string from the board's file: one named like a built-in isn't linked for that.
    expect(unlinked(one, 'toString')).toBe(one);
  });
});

describe('LoadWatch', () => {
  const watch = () => {
    vi.useFakeTimers();
    const gone: string[] = [];
    return { w: new LoadWatch((s) => gone.push(s), 1000), gone };
  };

  it('keeps a link when the page that loaded says hello, before or soon after the load', () => {
    const { w, gone } = watch();
    w.hello('f_a');
    w.loaded('f_a');
    w.loaded('f_b');
    vi.advanceTimersByTime(500);
    w.hello('f_b');
    vi.advanceTimersByTime(2000);
    expect(gone).toEqual([]);
  });

  it('drops it when a page loads and never says hello', () => {
    const { w, gone } = watch();
    w.loaded('f_a');
    w.hello('f_a');
    // The next page has no tag: the last page's late hello doesn't count for it.
    w.loaded('f_a');
    vi.advanceTimersByTime(1000);
    expect(gone).toEqual(['f_a']);
  });
});

describe('screens loaded with no inspector', () => {
  it('adds and removes a screen, handing back the same set when nothing changes', () => {
    const none = new Set<string>();
    const one = withBare(none, 'a');
    expect([...one]).toEqual(['a']);
    expect(withBare(one, 'a')).toBe(one);
    expect(none.size).toBe(0);
    expect(withoutBare(one, 'b')).toBe(one);
    expect(withoutBare(one, 'a').size).toBe(0);
  });
});
