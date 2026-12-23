// @vitest-environment happy-dom
import { Window as HappyWindow } from 'happy-dom';
import { beforeEach, describe, expect, it } from 'vitest';
import { CHOOSING_WINDOW, FrameReplay } from './frameReplay.ts';

type Nested = Window & typeof globalThis;
let clock: number;
let interacting: boolean;
let replay: FrameReplay;

const press = (x: number, y: number, button = 0) => new PointerEvent('pointerdown', { clientX: x, clientY: y, button });

/** A frame of the page's own at a box, its document a window of its own (happy-dom loads none). */
function frameAt(
  box: { left: number; top: number; width: number; height: number },
  parent: Document = document,
  layout = { width: box.width, height: box.height },
) {
  const win = new HappyWindow() as unknown as Nested;
  win.document.body.innerHTML = '<div id="map"><button id="zoom">+</button></div>';
  const frame = parent.createElement('iframe');
  Object.defineProperty(frame, 'contentDocument', { get: () => win.document, configurable: true });
  frame.getBoundingClientRect = () =>
    ({ ...box, right: box.left + box.width, bottom: box.top + box.height }) as DOMRect;
  Object.defineProperty(frame, 'offsetWidth', { value: layout.width });
  Object.defineProperty(frame, 'offsetHeight', { value: layout.height });
  parent.body.append(frame);
  return { frame, win, doc: win.document as unknown as Document };
}

/** What each event the frame's element hears, in order, and where. */
function listen(doc: Document, id: string) {
  const heard: string[] = [];
  const el = doc.getElementById(id) as HTMLElement;
  for (const type of ['pointerdown', 'mousedown', 'focus', 'pointerup', 'mouseup', 'click']) {
    el.addEventListener(type, (e) =>
      heard.push(`${type}${'clientX' in e ? `@${(e as MouseEvent).clientX},${(e as MouseEvent).clientY}` : ''}`),
    );
  }
  doc.elementFromPoint = () => el;
  return heard;
}

beforeEach(() => {
  clock = 1000;
  interacting = true;
  document.body.innerHTML = '';
  replay = new FrameReplay(
    document,
    () => interacting,
    () => clock,
  );
});

describe('the press that chose a screen, passed into a frame of the page’s own', () => {
  it('is done there as a click: pointer and mouse events, the focus, then the click', () => {
    const { doc } = frameAt({ left: 100, top: 50, width: 400, height: 300 });
    const heard = listen(doc, 'zoom');
    replay.noted(press(150, 90));
    replay.chosen();
    expect(heard).toEqual([
      'pointerdown@50,40',
      'mousedown@50,40',
      'focus',
      'pointerup@50,40',
      'mouseup@50,40',
      'click@0,0',
    ]);
  });

  it('is scaled by the page’s transform: a frame drawn at half its size', () => {
    const { doc } = frameAt({ left: 0, top: 0, width: 400, height: 300 }, document, { width: 800, height: 600 });
    const heard = listen(doc, 'zoom');
    replay.noted(press(100, 50));
    replay.chosen();
    expect(heard[0]).toBe('pointerdown@200,100');
  });

  it('goes to the topmost frame there, and into one inside it', () => {
    const outer = frameAt({ left: 0, top: 0, width: 500, height: 500 });
    const inner = frameAt({ left: 10, top: 10, width: 200, height: 200 }, outer.doc);
    const nestedDoc = inner.doc;
    const heard = listen(nestedDoc, 'zoom');
    outer.doc.elementFromPoint = () => inner.frame;
    replay.noted(press(60, 60));
    replay.chosen();
    expect(heard[0]).toBe('pointerdown@50,50');
  });

  it('is done once, and only for a press just before the screen was chosen', () => {
    const { doc } = frameAt({ left: 0, top: 0, width: 400, height: 300 });
    const heard = listen(doc, 'zoom');
    replay.noted(press(10, 10));
    clock += CHOOSING_WINDOW + 1;
    replay.chosen();
    expect(heard).toEqual([]);
    replay.noted(press(10, 10));
    replay.chosen();
    replay.chosen();
    expect(heard.filter((h) => h === 'click@0,0')).toHaveLength(1);
  });

  it('is not done outside Interact, for another button, or once forgotten', () => {
    const { doc } = frameAt({ left: 0, top: 0, width: 400, height: 300 });
    const heard = listen(doc, 'zoom');
    interacting = false;
    replay.noted(press(10, 10));
    replay.chosen();
    interacting = true;
    replay.noted(press(10, 10, 2));
    replay.chosen();
    replay.noted(press(10, 10));
    replay.forget();
    replay.chosen();
    expect(heard).toEqual([]);
  });

  it('is nothing for a press that was not on a frame, or on a frame from another site', () => {
    const { doc, frame } = frameAt({ left: 0, top: 0, width: 400, height: 300 });
    const heard = listen(doc, 'zoom');
    replay.noted(press(900, 900));
    replay.chosen();
    // A frame of another origin throws when its document is asked for.
    Object.defineProperty(frame, 'contentDocument', {
      get: () => {
        throw new DOMException('blocked', 'SecurityError');
      },
    });
    replay.noted(press(10, 10));
    expect(() => replay.chosen()).not.toThrow();
    expect(heard).toEqual([]);
  });

  it('is said, at the press, for a frame it can’t reach that is what was pressed', () => {
    const { frame, doc } = frameAt({ left: 20, top: 30, width: 400, height: 300 });
    const listened = listen(doc, 'zoom');
    Object.defineProperty(frame, 'contentDocument', { get: () => null });
    const said: unknown[] = [];
    replay = new FrameReplay(
      document,
      () => interacting,
      () => clock,
      (at) => said.push(at),
    );
    document.elementFromPoint = (x, y) => (x === 30 && y === 40 ? frame : document.body);
    replay.noted(press(30, 40));
    replay.chosen();
    expect(said).toEqual([{ x: 30, y: 40 }]);
    // Something of the page's own over the frame took the press.
    document.elementFromPoint = () => document.body;
    replay.noted(press(30, 40));
    replay.chosen();
    expect(said).toHaveLength(1);
    expect(listened).toEqual([]);
  });

  it('is said for a frame from another site inside a frame of the page’s own, at the press in the page', () => {
    const outer = frameAt({ left: 100, top: 100, width: 500, height: 500 });
    const inner = frameAt({ left: 10, top: 10, width: 200, height: 200 }, outer.doc);
    Object.defineProperty(inner.frame, 'contentDocument', { get: () => null });
    document.elementFromPoint = () => outer.frame;
    outer.doc.elementFromPoint = (x, y) => (x === 50 && y === 50 ? inner.frame : null);
    const said: unknown[] = [];
    replay = new FrameReplay(
      document,
      () => interacting,
      () => clock,
      (at) => said.push(at),
    );
    replay.noted(press(150, 150));
    replay.chosen();
    expect(said).toEqual([{ x: 150, y: 150 }]);
  });

  it('is not said for a frame that was reached', () => {
    const { frame, doc } = frameAt({ left: 0, top: 0, width: 400, height: 300 });
    listen(doc, 'zoom');
    document.elementFromPoint = () => frame;
    const said: unknown[] = [];
    replay = new FrameReplay(
      document,
      () => interacting,
      () => clock,
      (at) => said.push(at),
    );
    replay.noted(press(10, 10));
    replay.chosen();
    expect(said).toEqual([]);
  });
});
