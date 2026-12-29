// @vitest-environment happy-dom
import { afterEach, describe, expect, it, vi } from 'vitest';
import {
  busy,
  closeOpenMenus,
  commitDraft,
  handOnFocus,
  holdSpot,
  holdsDraft,
  keepsDeletes,
  pressHold,
} from './barFocus.ts';

afterEach(() => {
  document.body.innerHTML = '';
});

function bar(inside: string) {
  document.body.innerHTML = `<div class="focus-rest"></div><div id="bar">${inside}</div><input id="out">`;
  return document.querySelector<HTMLElement>('#bar') as HTMLElement;
}
const find = <T extends HTMLElement = HTMLElement>(selector: string) => document.querySelector<T>(selector) as T;
const rest = () => find('.focus-rest');

/** Whether a key pressed where the focus is reaches the board. */
function reachesBoard(key: string): boolean {
  const heard = vi.fn();
  window.addEventListener('keydown', heard);
  document.activeElement?.dispatchEvent(new KeyboardEvent('keydown', { key, bubbles: true }));
  window.removeEventListener('keydown', heard);
  return heard.mock.calls.length > 0;
}

describe('handOnFocus', () => {
  it('rests the focus where ⌫ deletes nothing when a focused button goes with the bar', () => {
    const node = bar('<button>Ask</button>');
    find('button').focus();
    handOnFocus(node);
    expect(document.activeElement).toBe(rest());
    expect(reachesBoard('Backspace')).toBe(false);
    // Nobody was typing: the tool keys stay the board's.
    expect(reachesBoard('h')).toBe(true);
  });

  it('keeps what someone types in a field from the board', () => {
    const node = bar('<input type="text">');
    find('#bar input').focus();
    handOnFocus(node);
    expect(document.activeElement).toBe(rest());
    expect(reachesBoard('h')).toBe(false);
  });

  // As where a panel's focus goes when the interface is hidden (panelFocus.ts).
  it('keeps only what deletes from a colour well or a checkbox, which nobody types in', () => {
    for (const type of ['color', 'checkbox']) {
      const node = bar(`<input type="${type}">`);
      find('#bar input').focus();
      handOnFocus(node);
      expect(reachesBoard('h')).toBe(true);
      expect(reachesBoard('Backspace')).toBe(false);
      rest().blur();
    }
  });

  it('leaves a focus that is elsewhere', () => {
    const node = bar('<button>Ask</button>');
    find('#out').focus();
    handOnFocus(node);
    expect(document.activeElement).toBe(find('#out'));
  });
});

describe('closeOpenMenus', () => {
  it('presses every open button, the inner ones first, keeping the focus on one that stays', () => {
    const node = bar(
      '<div><button id="space" aria-expanded="true">Space</button><div><button id="token" aria-expanded="true">◇</button><button id="row">--a</button></div></div>',
    );
    const pressed: string[] = [];
    for (const id of ['space', 'token']) find(`#${id}`).addEventListener('click', () => pressed.push(id));
    find('#row').focus();
    closeOpenMenus(node);
    expect(pressed).toEqual(['token', 'space']);
    expect(document.activeElement).toBe(find('#space'));
  });

  it('does nothing with nothing open', () => {
    const node = bar('<button aria-expanded="false">Space</button>');
    const click = vi.fn();
    find('button').addEventListener('click', click);
    closeOpenMenus(node);
    expect(click).not.toHaveBeenCalled();
  });
});

describe('holding still', () => {
  it('is busy with the focus or an open menu in it', () => {
    const node = bar('<button aria-expanded="false">Space</button>');
    expect(busy(null)).toBe(false);
    expect(busy(node)).toBe(false);
    find('button').focus();
    expect(busy(node)).toBe(true);
    find('button').blur();
    find('button').setAttribute('aria-expanded', 'true');
    expect(busy(node)).toBe(true);
  });

  it('holds its spot while busy, until the board itself moves', () => {
    const first = holdSpot(null, 'v1', { left: 1, top: 1 }, true);
    expect(first).toEqual({ view: 'v1', spot: { left: 1, top: 1 } });
    expect(holdSpot(first, 'v1', { left: 9, top: 9 }, true)).toEqual(first);
    expect(holdSpot(first, 'v2', { left: 9, top: 9 }, true)?.spot).toEqual({ left: 9, top: 9 });
    expect(holdSpot(first, 'v1', { left: 9, top: 9 }, false)?.spot).toEqual({ left: 9, top: 9 });
  });

  it('keeps a busy bar whose element has gone by itself, and no other', () => {
    const held = holdSpot(null, 'v1', { left: 1, top: 1 }, false);
    expect(holdSpot(held, 'v1', null, true)).toEqual(held);
    expect(holdSpot(held, 'v1', null, false)).toBeNull();
    expect(holdSpot(held, 'v2', null, true)).toBeNull();
    expect(holdSpot(null, 'v1', null, true)).toBeNull();
  });
});

describe('keepsDeletes', () => {
  it('keeps from the board what would delete, where nobody is typing', () => {
    const node = bar('<button>Ask</button><input type="text">');
    const button = node.querySelector('button');
    expect(keepsDeletes({ key: 'Backspace', target: button })).toBe(true);
    expect(keepsDeletes({ key: 'Delete', target: button })).toBe(true);
    expect(keepsDeletes({ key: 'h', target: button })).toBe(false);
    expect(keepsDeletes({ key: 'Backspace', target: node.querySelector('input') })).toBe(false);
  });
});

describe('a field being typed in', () => {
  it('holds a draft when it has no undo of the board’s', () => {
    const node = bar('<input type="text"><input type="text" data-canvas-undo="true"><input type="search">');
    const [draft, plain, search] = node.querySelectorAll('input');
    expect(holdsDraft(node, draft as Element)).toBe(true);
    expect(holdsDraft(node, plain as Element)).toBe(false);
    expect(holdsDraft(node, search as Element)).toBe(false);
    expect(holdsDraft(node, find('#out'))).toBe(false);
    expect(holdsDraft(null, draft as Element)).toBe(false);
  });

  it('is left, so that it applies, before what holds it closes', () => {
    const node = bar('<input type="text"><button>x</button>');
    find('#bar input').focus();
    commitDraft(node);
    expect(document.activeElement).toBe(document.body);
    find('#bar button').focus();
    commitDraft(node);
    expect(document.activeElement).toBe(find('#bar button'));
  });
});

describe('pressHold', () => {
  it('is held from a press until the pointer is let go, wherever that is', () => {
    const released = vi.fn();
    const hold = pressHold(released);
    expect(hold.held()).toBe(false);
    hold.press();
    expect(hold.held()).toBe(true);
    window.dispatchEvent(new Event('pointerup'));
    expect(hold.held()).toBe(false);
    hold.press();
    window.dispatchEvent(new Event('pointercancel'));
    expect(hold.held()).toBe(false);
    // Once for each press, so that what was held can be drawn where it now belongs.
    expect(released).toHaveBeenCalledTimes(2);
  });
});
