// @vitest-environment happy-dom
import { describe, expect, it, vi } from 'vitest';
import type { Overlay } from './overlay.ts';
import { Picker } from './picker.ts';
import { ElementRegistry } from './registry.ts';

function setup(mode: 'inspect' | 'comment' | 'interact' = 'inspect') {
  document.body.innerHTML = '<main><button id="b">Go</button></main>';
  const send = vi.fn();
  const picker = new Picker(
    send,
    () => mode,
    new ElementRegistry(),
    {} as Overlay,
    () => [],
    undefined,
    true,
  );
  const button = document.getElementById('b') as HTMLElement;
  const pageSaw = vi.fn();
  button.addEventListener('click', pageSaw);
  return { picker, send, button, pageSaw };
}

// happy-dom makes every event untrusted, as a page's own `dispatchEvent` or `click()` does.
describe('a click the page made itself', () => {
  it('is not selected from and not stopped, so a popovertarget or a carousel works in Design mode', () => {
    const { picker, button, pageSaw } = setup();
    const click = new MouseEvent('click', { bubbles: true, cancelable: true });
    button.dispatchEvent(click);
    expect(picker.selected).toBeNull();
    expect(click.defaultPrevented).toBe(false);
    expect(pageSaw).toHaveBeenCalledTimes(1);
  });

  it('is not a comment, a right-click or a hover either', () => {
    const { picker, send, button } = setup('comment');
    button.dispatchEvent(new MouseEvent('click', { bubbles: true, cancelable: true }));
    button.dispatchEvent(new MouseEvent('contextmenu', { bubbles: true, cancelable: true }));
    button.dispatchEvent(new MouseEvent('pointermove', { bubbles: true }));
    expect(send).not.toHaveBeenCalled();
    expect(picker.hovered).toBeNull();
  });

  it('is not what a press the page made is: mousedown and dblclick go through to the page', () => {
    const { button } = setup();
    for (const type of ['pointerdown', 'mousedown', 'pointerup', 'mouseup', 'dblclick']) {
      const e = new MouseEvent(type, { bubbles: true, cancelable: true });
      button.dispatchEvent(e);
      expect(e.defaultPrevented).toBe(false);
    }
  });
});

describe('a click a person made', () => {
  it('is selected and stopped', () => {
    document.body.innerHTML = '<main><button id="b">Go</button></main>';
    const picker = new Picker(
      vi.fn(),
      () => 'inspect',
      new ElementRegistry(),
      {} as Overlay,
      () => [],
      undefined,
      false,
      () => true,
    );
    const click = new MouseEvent('click', { bubbles: true, cancelable: true });
    document.getElementById('b')?.dispatchEvent(click);
    expect(picker.selected?.id).toBe('b');
    expect(click.defaultPrevented).toBe(true);
  });
});
