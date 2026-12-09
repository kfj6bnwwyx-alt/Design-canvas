import { afterEach, describe, expect, it, vi } from 'vitest';
import { framePointer, watchFramePointer } from './framePointer.ts';

/** A document and window to listen on. A real event's `isTrusted` can't be set, which is rather the point of it. */
function fakeShell() {
  const listening = new Map<string, EventListener>();
  const focus = { has: true };
  const listen = {
    addEventListener: (type: string, f: EventListener) => listening.set(type, f),
    removeEventListener: (type: string) => listening.delete(type),
  };
  const doc = { ...listen, hasFocus: () => focus.has } as unknown as Document;
  const win = listen as unknown as Window;
  const fire = (type: string, el: unknown, isTrusted = true, relatedTarget: unknown = {}) =>
    listening.get(type)?.({ type, target: el, relatedTarget, isTrusted } as unknown as Event);
  return { doc, win, focus, fire };
}
/** An iframe the browser has under the pointer while `hover.on`, still on the page while `isConnected`. */
const iframe = (name = 'a') => ({ tagName: 'IFRAME', name, isConnected: true, hovered: true }) as unknown as Element;
const hovered = (el: Element) => (el as unknown as { hovered: boolean }).hovered;
const div = { tagName: 'DIV' } as unknown as Element;

function watching() {
  const over = framePointer(hovered);
  const shell = fakeShell();
  const stop = watchFramePointer(over, shell.doc, shell.win);
  return { over, stop, ...shell };
}

describe('framePointer', () => {
  afterEach(() => vi.useRealTimers());

  it("knows the pointer is over a screen once it's come onto that screen's iframe in the shell", () => {
    const { over, fire } = watching();
    const a = iframe('a');
    const b = iframe('b');
    expect(over.isOver(a)).toBe(false);
    fire('pointerover', a);
    expect(over.isOver(a)).toBe(true);
    expect(over.isOver(b)).toBe(false);
    fire('pointerover', b);
    expect(over.isOver(a)).toBe(false);
    expect(over.isOver(b)).toBe(true);
  });

  it('forgets it when the pointer leaves the iframe, comes onto anything else, or leaves the window', () => {
    const { over, fire } = watching();
    const a = iframe();
    fire('pointerover', a);
    fire('pointerout', a);
    expect(over.isOver(a)).toBe(false);
    fire('pointerover', a);
    fire('pointerover', div);
    expect(over.isOver(a)).toBe(false);
    fire('pointerover', a);
    fire('pointerout', div, true, null);
    expect(over.isOver(a)).toBe(false);
  });

  it('forgets it when the board moves the screen from under a still pointer, or the screen goes', () => {
    const { over, fire } = watching();
    const a = iframe();
    fire('pointerover', a);
    (a as unknown as { hovered: boolean }).hovered = false;
    expect(over.isOver(a)).toBe(false);
    (a as unknown as { hovered: boolean }).hovered = true;
    expect(over.isOver(a)).toBe(true);
    (a as unknown as { isConnected: boolean }).isConnected = false;
    expect(over.isOver(a)).toBe(false);
  });

  it('forgets it when the window loses focus to elsewhere, but not to a screen in it', () => {
    vi.useFakeTimers();
    const { over, fire, focus } = watching();
    const a = iframe();
    fire('pointerover', a);
    fire('blur', {});
    vi.runAllTimers();
    expect(over.isOver(a)).toBe(true);
    focus.has = false;
    fire('blur', {});
    vi.runAllTimers();
    expect(over.isOver(a)).toBe(false);
  });

  it("isn't fooled by an event from a script, and asks nothing of the page", () => {
    const { over, fire } = watching();
    const a = iframe();
    fire('pointerover', a, false);
    expect(over.isOver(a)).toBe(false);
    expect(over.isOver(undefined)).toBe(false);
  });

  it('stops listening when told to', () => {
    const { over, fire, stop } = watching();
    stop();
    const a = iframe();
    fire('pointerover', a);
    expect(over.isOver(a)).toBe(false);
  });
});
