// @vitest-environment happy-dom
import { describe, expect, it, vi } from 'vitest';
import type { InspectMode } from '../shared/protocol.ts';
import type { Overlay } from './overlay.ts';
import { Picker } from './picker.ts';
import { ElementRegistry } from './registry.ts';

describe('a right-click in a screen', () => {
  it('opens the board’s menu while the inspector has the pointer, and is left to the page in Interact', () => {
    document.body.innerHTML = '<main><button id="b">Buy</button></main>';
    const send = vi.fn();
    let mode: InspectMode = 'inspect';
    const editing = { on: false };
    new Picker(
      send,
      () => mode,
      new ElementRegistry(),
      {} as Overlay,
      () => [],
      () => editing.on,
      true,
      () => true, // events made by a test aren't from a person
    );
    const pageSaw = vi.fn();
    document.getElementById('b')?.addEventListener('contextmenu', pageSaw);
    const rightClick = () => {
      const e = new MouseEvent('contextmenu', { bubbles: true, cancelable: true, clientX: 12, clientY: 34 });
      document.getElementById('b')?.dispatchEvent(e);
      return e;
    };

    const first = rightClick();
    expect(send).toHaveBeenCalledWith({ type: 'context-menu', x: 12, y: 34 });
    // Neither the browser's menu nor the page's own handlers.
    expect(first.defaultPrevented).toBe(true);
    expect(pageSaw).not.toHaveBeenCalled();

    send.mockClear();
    mode = 'comment';
    rightClick();
    expect(send).toHaveBeenCalledWith({ type: 'context-menu', x: 12, y: 34 });

    send.mockClear();
    mode = 'interact';
    const own = rightClick();
    expect(send).not.toHaveBeenCalled();
    expect(own.defaultPrevented).toBe(false);
    expect(pageSaw).toHaveBeenCalled();

    // Text being written in place keeps its menu (spelling, paste).
    mode = 'inspect';
    editing.on = true;
    rightClick();
    expect(send).not.toHaveBeenCalled();
  });
});
