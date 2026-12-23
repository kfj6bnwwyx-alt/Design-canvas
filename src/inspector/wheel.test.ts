// @vitest-environment happy-dom
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import type { InspectorMessage } from '../shared/protocol.ts';
import { WHEEL_QUIET_MS } from '../shared/wheelGesture.ts';
import { PageWheel } from './wheel.ts';

/** happy-dom has no layout: give a box the scroll metrics a browser would. */
function metrics(el: Element, m: Record<string, number>) {
  for (const [k, v] of Object.entries(m)) Object.defineProperty(el, k, { value: v, configurable: true });
}

let sent: InspectorMessage[];
let clock: number;
let wheel: PageWheel;
const cleanups: (() => void)[] = [];

/** happy-dom's events are never trusted: these tests mark a page's own made-up ones instead. */
const forged = new WeakSet<Event>();

function install(focused: boolean) {
  wheel = new PageWheel((m) => sent.push(m), focused, { now: () => clock, trusted: (e) => !forged.has(e) });
  cleanups.push(wheel.install(window));
}

/** A wheel over `el`; whether the browser would still scroll (nothing prevented it). */
function spin(el: Element, init: WheelEventInit = { deltaY: 40 }, after = 16, made = false): boolean {
  clock += after;
  const e = new WheelEvent('wheel', { bubbles: true, cancelable: true, ...init });
  if (made) forged.add(e);
  // happy-dom's WheelEvent leaves out the modifier keys.
  if (init.ctrlKey) Object.defineProperty(e, 'ctrlKey', { value: true });
  el.dispatchEvent(e);
  return !e.defaultPrevented;
}

const $ = (id: string) => document.getElementById(id) as HTMLElement;
const forwarded = () => sent.filter((m) => m.type === 'wheel').length;

beforeEach(() => {
  sent = [];
  clock = 1000;
  document.body.innerHTML = `
    <div id="list" style="overflow-y: auto"><span id="row">Row</span></div>
    <div id="map"></div>
    <p id="plain">text</p>`;
  metrics($('list'), { scrollTop: 0, scrollHeight: 600, clientHeight: 200 });
});

afterEach(() => {
  for (const c of cleanups.splice(0)) c();
});

describe('an unfocused screen', () => {
  it('pans the board over a box that could scroll, and the page never hears it', () => {
    install(false);
    const heard = vi.fn();
    $('list').addEventListener('wheel', heard);
    expect(spin($('row'))).toBe(false);
    expect(forwarded()).toBe(1);
    expect(heard).not.toHaveBeenCalled();
  });
});

describe('a focused screen', () => {
  beforeEach(() => install(true));

  it('scrolls a box that can scroll', () => {
    expect(spin($('row'))).toBe(true);
    expect(forwarded()).toBe(0);
  });

  it('always zooms the board', () => {
    expect(spin($('row'), { deltaY: -40, ctrlKey: true })).toBe(false);
    expect(sent).toMatchObject([{ type: 'wheel', wheel: { dy: -40, zoom: true } }]);
  });

  it('pans the board where nothing scrolls and the page does not use the wheel', () => {
    expect(spin($('plain'))).toBe(false);
    expect(forwarded()).toBe(1);
  });

  it('leaves the wheel to a page that uses it where nothing scrolls, such as a map', () => {
    $('map').addEventListener('wheel', (e) => e.preventDefault());
    spin($('map'));
    expect(forwarded()).toBe(0);
  });

  it('keeps a scroll in the box at its end, until the wheel has been quiet', () => {
    spin($('row'));
    metrics($('list'), { scrollTop: 400 });
    expect(spin($('row'))).toBe(true);
    expect(forwarded()).toBe(0);
    // A new gesture, at the end: the board.
    spin($('row'), { deltaY: 40 }, WHEEL_QUIET_MS + 1);
    expect(forwarded()).toBe(1);
  });

  it('keeps panning when a pan from the board comes onto it', () => {
    wheel.boardWheel();
    expect(spin($('row'))).toBe(false);
    expect(forwarded()).toBe(1);
    // Momentum keeps it the board's.
    spin($('row'));
    expect(forwarded()).toBe(2);
    // Once the wheel has been still, it scrolls the box.
    expect(spin($('row'), { deltaY: 40 }, WHEEL_QUIET_MS + 1)).toBe(true);
    expect(forwarded()).toBe(2);
  });

  it('pans again once it loses focus', () => {
    spin($('row'));
    wheel.setFocus(false);
    expect(spin($('row'))).toBe(false);
    expect(forwarded()).toBe(1);
  });
});

describe('what the page can do', () => {
  it('cannot pan the board with a wheel it made up', () => {
    install(false);
    expect(spin($('row'), { deltaY: 800 }, 16, true)).toBe(true);
    expect(forwarded()).toBe(0);
  });

  it('pans the board where nothing scrolls, even if a part of the page stops the wheel on its way', async () => {
    install(true);
    $('map').addEventListener('wheel', (e) => e.stopPropagation());
    spin($('map'));
    await new Promise((r) => setTimeout(r, 0));
    expect(forwarded()).toBe(1);
  });
});

describe('a wheel the page stops on its way', () => {
  it('loses none when a second comes before the first is settled, as on a busy page', async () => {
    install(true);
    // The page stops each before it bubbles to the window: only `capture` runs, then the check after dispatch.
    const made = () => {
      const e = new WheelEvent('wheel', { deltaY: 30, bubbles: true, cancelable: true });
      Object.defineProperty(e, 'target', { value: $('map') });
      return e;
    };
    wheel.capture(made());
    clock += 8;
    wheel.capture(made());
    await new Promise((r) => setTimeout(r, 10));
    expect(forwarded()).toBe(2);
  });
});

describe('what the board is told', () => {
  beforeEach(() => install(true));
  const kept = () => sent.filter((m) => m.type === 'wheel-kept').length;

  it('that the page kept each wheel while it scrolls in the screen, so a hold ends a quiet spell after the last', () => {
    spin($('row'), { deltaY: 40 }, 16);
    spin($('row'), { deltaY: 40 }, 16);
    expect(kept()).toBe(2);
    spin($('row'), { deltaY: 40 }, 50);
    expect(kept()).toBe(3);
  });

  it('nothing of a wheel it pans with', () => {
    spin($('plain'));
    expect(kept()).toBe(0);
  });

  it('that the page was pressed, for a real press only', () => {
    $('plain').dispatchEvent(new PointerEvent('pointerdown', { bubbles: true }));
    const made = new PointerEvent('pointerdown', { bubbles: true });
    forged.add(made);
    $('plain').dispatchEvent(made);
    expect(sent.filter((m) => m.type === 'pressed')).toHaveLength(1);
  });

  it('that a key was pressed, for a real key only, and at most every 100 ms, with nothing of the key in it', () => {
    const key = () => $('plain').dispatchEvent(new KeyboardEvent('keydown', { bubbles: true, key: 'a' }));
    key();
    clock += 50;
    key();
    clock += 100;
    key();
    const made = new KeyboardEvent('keydown', { bubbles: true, key: 'b' });
    forged.add(made);
    clock += 200;
    $('plain').dispatchEvent(made);
    expect(sent.filter((m) => m.type === 'keyed')).toEqual([{ type: 'keyed' }, { type: 'keyed' }]);
  });
});

describe('the rest of a scroll the board carries on', () => {
  beforeEach(() => install(true));

  it('scrolls the box that was scrolling, at once, and keeps the wheel while it moves', () => {
    spin($('row'));
    const scrollBy = vi.fn();
    Object.defineProperty($('list'), 'scrollBy', { value: scrollBy, configurable: true });
    sent = [];
    wheel.scrollOn({ dx: 0, dy: 30, zoom: false });
    expect(scrollBy).toHaveBeenCalledWith({ left: 0, top: 30, behavior: 'instant' });
  });

  it('keeps the wheel only when the box moved, and says nothing at its end', () => {
    spin($('row'));
    sent = [];
    // A box that doesn't move under scrollBy is at its end.
    Object.defineProperty($('list'), 'scrollBy', { value: () => {}, configurable: true });
    wheel.scrollOn({ dx: 0, dy: 30, zoom: false });
    expect(sent).toEqual([]);
    Object.defineProperty($('list'), 'scrollBy', {
      value: () => metrics($('list'), { scrollTop: 30 }),
      configurable: true,
    });
    wheel.scrollOn({ dx: 0, dy: 30, zoom: false });
    expect(sent).toEqual([{ type: 'wheel-kept' }]);
  });

  it('does nothing when no scroll began here, for a zoom, or for a box taken off the page', () => {
    const scrollBy = vi.fn();
    Object.defineProperty($('list'), 'scrollBy', { value: scrollBy, configurable: true });
    wheel.scrollOn({ dx: 0, dy: 30, zoom: false });
    spin($('row'));
    wheel.scrollOn({ dx: 0, dy: 30, zoom: true });
    $('list').remove();
    wheel.scrollOn({ dx: 0, dy: 30, zoom: false });
    expect(scrollBy).not.toHaveBeenCalled();
  });

  it('follows a new gesture to the box it scrolls, not the old one', () => {
    metrics($('list'), { scrollTop: 0, scrollHeight: 600, clientHeight: 200 });
    spin($('row'));
    const first = vi.fn();
    Object.defineProperty($('list'), 'scrollBy', { value: first, configurable: true });
    spin($('plain'), { deltaY: 40 }, WHEEL_QUIET_MS + 1);
    wheel.scrollOn({ dx: 0, dy: 30, zoom: false });
    expect(first).not.toHaveBeenCalled();
  });
});

describe('a wheel over the page', () => {
  // A page loaded under a resting pointer may hear no move, so the wheel is the first word that someone is here.
  it('is told, one the board takes too, and not one the page made up', () => {
    const turned = vi.fn();
    const own = new PageWheel(() => {}, false, { trusted: (e) => !forged.has(e), turned });
    cleanups.push(own.install(window));
    spin(document.body);
    expect(turned).toHaveBeenCalledTimes(1);
    spin(document.body, { deltaY: 40 }, 16, true);
    expect(turned).toHaveBeenCalledTimes(1);
  });
});
