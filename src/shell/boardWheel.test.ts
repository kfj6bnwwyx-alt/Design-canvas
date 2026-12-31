// @vitest-environment happy-dom
import { beforeEach, describe, expect, it, vi } from 'vitest';
import { WHEEL_QUIET_MS } from '../shared/wheelGesture.ts';
import { type BoardWheel, createBoardWheel } from './boardWheel.ts';

function metrics(el: Element, m: Record<string, number>) {
  for (const [k, v] of Object.entries(m)) Object.defineProperty(el, k, { value: v, configurable: true });
}

const $ = (id: string) => document.getElementById(id) as HTMLElement;
const down = { dx: 0, dy: 40, zoom: false };

let wheel: BoardWheel;
/** The screens the board sees the pointer on. */
let pointerOn: Set<string>;
const iframe = (id: string) => Object.assign(document.createElement('iframe'), { id });

beforeEach(() => {
  pointerOn = new Set(['f1']);
  wheel = createBoardWheel((el) => !!el && pointerOn.has(el.id));
  document.body.innerHTML = `
    <div id="doc" data-canvas-item="doc:d1" class="doc-card">
      <div id="table" style="overflow-x: auto"><span id="cell">cell</span></div>
    </div>
    <ol id="thread" class="scrolls-itself" style="overflow-y: auto"><li id="message">hi</li></ol>`;
  metrics($('table'), { scrollLeft: 0, scrollWidth: 900, clientWidth: 300 });
  metrics($('thread'), { scrollTop: 0, scrollHeight: 600, clientHeight: 200 });
});

describe('a wheel on the board’s own page', () => {
  it('pans over a card that is not selected, even over what could scroll', () => {
    expect(wheel.onBoard($('cell'), { dx: 40, dy: 0, zoom: false }, 0)).toBe('board');
  });

  it('scrolls a box in the selected card, and pans where nothing in it can', () => {
    $('doc').classList.add('is-selected');
    expect(wheel.onBoard($('cell'), { dx: 40, dy: 0, zoom: false }, 0)).toBe('item');
    expect(wheel.onBoard($('doc'), down, 1000)).toBe('board');
  });

  it('scrolls something opened, such as a comment’s thread, but always zooms the board', () => {
    expect(wheel.onBoard($('message'), down, 0)).toBe('item');
    expect(wheel.onBoard($('message'), { ...down, zoom: true }, 1000)).toBe('board');
  });

  it('scrolls a list of the bar at an element, and pans over the rest of the bar', () => {
    document.body.innerHTML = `<div class="element-bar"><span id="field">Size</span>
      <div id="list" class="token-choices" style="overflow-y: auto"><button id="row">--a</button></div></div>`;
    metrics($('list'), { scrollTop: 0, scrollHeight: 600, clientHeight: 200 });
    expect(wheel.onBoard($('row'), down, 0)).toBe('item');
    expect(wheel.onBoard($('field'), down, 1000)).toBe('board');
  });

  it('keeps panning when a pan crosses something that would scroll', () => {
    wheel.moved(0);
    expect(wheel.onBoard($('message'), down, 16)).toBe('board');
    expect(wheel.onBoard($('message'), down, 16 + WHEEL_QUIET_MS + 1)).toBe('item');
  });

  it('keeps a scroll in its box at the end, until the wheel has been quiet', () => {
    wheel.onBoard($('message'), down, 0);
    metrics($('thread'), { scrollTop: 400 });
    expect(wheel.onBoard($('message'), down, 16)).toBe('item');
    expect(wheel.onBoard($('message'), down, 16 + WHEEL_QUIET_MS + 1)).toBe('board');
  });
});

describe('the focused screen', () => {
  it('hears that the board is being wheeled, now and then, unless the wheel came from it', () => {
    const tell = vi.fn();
    wheel.focus('f1', tell);
    wheel.moved(0, 'f2');
    wheel.moved(10);
    wheel.moved(20, 'f1');
    expect(tell).toHaveBeenCalledTimes(1);
    expect(tell).toHaveBeenCalledWith('f1');
    wheel.moved(100);
    expect(tell).toHaveBeenCalledTimes(2);
  });

  it('is heard straight away once another screen is focused, and none is told with none focused', () => {
    const tell = vi.fn();
    wheel.focus('f1', tell);
    wheel.moved(0);
    wheel.focus('f2', tell);
    wheel.moved(1);
    expect(tell).toHaveBeenLastCalledWith('f2');
    wheel.focus(null, tell);
    wheel.moved(500);
    expect(tell).toHaveBeenCalledTimes(2);
  });
});

describe('a wheel from a screen', () => {
  it('is bounded to what a real wheel could give', () => {
    expect(wheel.fromScreen('f1', iframe('f1'), { dx: 0, dy: 1e9, zoom: false }, 0)).toEqual({
      dx: 0,
      dy: 800,
      zoom: false,
    });
    for (let i = 0; i < 20; i++) wheel.fromScreen('f1', iframe('f1'), { dx: 0, dy: 800, zoom: false }, 1);
    expect(wheel.fromScreen('f1', iframe('f1'), down, 1)).toBeNull();
  });

  it('is taken only from the screen the board sees the pointer on', () => {
    expect(wheel.fromScreen('f2', iframe('f2'), down, 0)).toBeNull();
    expect(wheel.fromScreen('f1', iframe('f1'), down, 0)).not.toBeNull();
  });

  it('has a budget for each screen, so one page’s flood leaves another’s wheel alone', () => {
    pointerOn.add('f2');
    for (let i = 0; i < 20; i++) wheel.fromScreen('f2', iframe('f2'), { dx: 0, dy: 800, zoom: false }, 0);
    expect(wheel.fromScreen('f1', iframe('f1'), down, 0)).not.toBeNull();
  });
});

describe('a scroll kept by a screen', () => {
  it('holds the board still if the pointer drifts off mid-gesture, no longer than the screen keeps the wheel', () => {
    wheel.kept('f1', iframe('f1'), 0);
    expect(wheel.onBoard(document.body, down, 16)).toBe('hold');
    // Wheeling on the board doesn't make the hold last: only the screen still keeping the wheel does.
    expect(wheel.onBoard(document.body, down, WHEEL_QUIET_MS + 1)).toBe('board');
  });

  it('can’t take a gesture that began on the board', () => {
    expect(wheel.onBoard(document.body, down, 0)).toBe('board');
    wheel.moved(0);
    wheel.kept('f1', iframe('f1'), 16);
    expect(wheel.onBoard(document.body, down, 32)).toBe('board');
  });

  it('holds another screen’s forwarded wheel too, but never a zoom', () => {
    pointerOn.add('f2');
    wheel.kept('f1', iframe('f1'), 0);
    expect(wheel.fromScreen('f2', iframe('f2'), down, 16)).toBeNull();
    expect(wheel.onBoard(document.body, { ...down, zoom: true }, 32)).toBe('board');
  });

  it('is believed only from the screen the board sees the pointer on', () => {
    wheel.kept('f2', iframe('f2'), 0);
    expect(wheel.onBoard(document.body, down, 16)).toBe('board');
  });
});

describe('the rest of a scroll that left its screen', () => {
  let sent: { frameId: string; wheel: unknown }[];
  beforeEach(() => {
    sent = [];
    wheel.scrollingWith((frameId, w) => sent.push({ frameId, wheel: w }));
  });

  it('is sent to the screen that kept the wheel, as it came, while it keeps it', () => {
    wheel.kept('f1', iframe('f1'), 0);
    expect(wheel.onBoard(document.body, down, 16)).toBe('hold');
    expect(wheel.forward(down, 16)).toBe(true);
    expect(sent).toEqual([{ frameId: 'f1', wheel: { ...down } }]);
  });

  it('goes on past the quiet time while each step off the screen comes within it', () => {
    wheel.kept('f1', iframe('f1'), 0);
    // The screen's own word can't refresh the hold once the pointer is off it; the steps the board carries on do.
    for (let t = 100; t <= 500; t += 100) {
      expect(wheel.onBoard(document.body, down, t)).toBe('hold');
      expect(wheel.forward(down, t)).toBe(true);
    }
    expect(sent).toHaveLength(5);
    expect(wheel.onBoard(document.body, down, 500 + WHEEL_QUIET_MS + 1)).toBe('board');
  });

  it('is sent to nobody once the screen has stopped keeping the wheel, nor for a zoom', () => {
    wheel.kept('f1', iframe('f1'), 0);
    expect(wheel.forward({ ...down, zoom: true }, 16)).toBe(false);
    expect(wheel.forward(down, WHEEL_QUIET_MS + 1)).toBe(false);
    expect(sent).toEqual([]);
  });

  it('is sent to nobody when no screen kept the wheel, or the gesture began on the board', () => {
    expect(wheel.forward(down, 0)).toBe(false);
    wheel.moved(10);
    wheel.kept('f1', iframe('f1'), 16);
    expect(wheel.forward(down, 32)).toBe(false);
  });

  it('is bounded by the same budget as the wheels a screen forwards', () => {
    wheel.kept('f1', iframe('f1'), 0);
    let taken = 0;
    for (let i = 0; i < 40; i++) if (wheel.forward({ dx: 0, dy: 800, zoom: false }, 10 + i)) taken++;
    expect(taken).toBeGreaterThan(0);
    expect(taken).toBeLessThan(40);
    expect(sent.every((m) => (m.wheel as { dy: number }).dy <= 800)).toBe(true);
  });
});

describe('a screen that leaves the board', () => {
  it('no longer holds the board still, nor is sent the rest of a scroll', () => {
    const sent = vi.fn();
    wheel.scrollingWith(sent);
    wheel.kept('f1', iframe('f1'), 0);
    expect(wheel.onBoard(document.body, down, 10)).toBe('hold');
    wheel.forget('f1');
    expect(wheel.onBoard(document.body, down, 20)).toBe('board');
    expect(wheel.forward(down, 30)).toBe(false);
    expect(sent).not.toHaveBeenCalled();
  });
});
