// @vitest-environment happy-dom
import { afterAll, describe, expect, it, vi } from 'vitest';
import type { Overlay } from './overlay.ts';
import { Picker } from './picker.ts';
import { EVERY } from './rectTelling.ts';
import { ElementRegistry } from './registry.ts';

// Its own file: a picker listens on the window for good.
describe('the selection’s box, told as it moves', () => {
  vi.useFakeTimers({ toFake: ['setTimeout', 'clearTimeout', 'performance'] });
  afterAll(() => {
    vi.useRealTimers();
  });
  document.body.innerHTML = '<main><button>Go</button></main>';
  const button = document.querySelector('button') as HTMLElement;
  let box = new DOMRect(10, 100, 50, 20);
  button.getBoundingClientRect = () => box;
  const send = vi.fn();
  const registry = new ElementRegistry();
  const picker = new Picker(
    send,
    () => 'inspect',
    registry,
    {} as Overlay,
    () => [],
  );
  const told = () => send.mock.calls.map(([m]) => m).filter((m) => m.type === 'selected-rect');

  it('is silent with nothing selected', () => {
    picker.tellRect();
    expect(send).not.toHaveBeenCalled();
  });

  it('says nothing while the element is where the snapshot had it', () => {
    picker.select(button);
    picker.tellRect();
    expect(told()).toEqual([]);
  });

  const message = (y: number, scrolled: boolean) => ({
    type: 'selected-rect',
    id: registry.idOf(button),
    rect: { x: 10, y, width: 50, height: 20 },
    scrolled,
  });

  it('says once, the box alone, when the page has moved it', () => {
    vi.advanceTimersByTime(1000);
    box = new DOMRect(10, -40, 50, 20);
    picker.tellRect();
    picker.tellRect();
    expect(told()).toEqual([message(-40, false)]);
  });

  it('holds back a box moving by itself, and tells where it ended up without being asked again', () => {
    send.mockClear();
    box = new DOMRect(10, -50, 50, 20);
    picker.tellRect();
    box = new DOMRect(10, -60, 50, 20);
    picker.tellRect();
    expect(told()).toEqual([]);
    vi.advanceTimersByTime(EVERY);
    expect(told()).toEqual([message(-60, false)]);
  });

  it('says at once that a box moved by a scroll', () => {
    send.mockClear();
    (document.querySelector('main') as HTMLElement).scrollTop = 30;
    box = new DOMRect(10, -90, 50, 20);
    picker.tellRect();
    expect(told()).toEqual([message(-90, true)]);
  });
});
