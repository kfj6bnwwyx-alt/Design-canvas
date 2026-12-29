// @vitest-environment happy-dom
import { describe, expect, it, vi } from 'vitest';
import type { Overlay } from './overlay.ts';
import { Picker } from './picker.ts';
import { ElementRegistry } from './registry.ts';

// Its own file: a picker listens on the window for good.
describe('the selection’s box, told as it moves', () => {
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

  it('says once, the box alone, when the page has moved it', () => {
    box = new DOMRect(10, -40, 50, 20);
    picker.tellRect();
    picker.tellRect();
    const rect = { x: 10, y: -40, width: 50, height: 20 };
    expect(told()).toEqual([{ type: 'selected-rect', id: registry.idOf(button), rect }]);
  });
});
