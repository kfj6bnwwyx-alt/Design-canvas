// @vitest-environment happy-dom
import { Window as HappyWindow } from 'happy-dom';
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { NO_CLOCK_LIMIT } from '../../scripts/cpuTime.ts';
import { watchOwnFrames } from './ownFrames.ts';

// CPU-bound with nothing to wait for: the clock's limit would only fail it on a busy machine (see NO_CLOCK_LIMIT).
vi.setConfig({ testTimeout: NO_CLOCK_LIMIT });

// happy-dom doesn't load frames: each is a window of its own, set as the frame's, as a loaded one's is.
type Nested = Window & typeof globalThis;
const makeWin = () => new HappyWindow() as unknown as Nested;
const settled = () => new Promise((r) => setTimeout(r, 0));

let log: string[] = [];
let stop: () => void = () => {};
const names = new WeakMap<Window, string>();
let counter = 0;

const addFrame = (into: Document = document, win: Nested = makeWin()) => {
  const frame = into.createElement('iframe');
  let current = win;
  Object.defineProperty(frame, 'contentWindow', { get: () => current, configurable: true });
  (into.body ?? into.documentElement).append(frame);
  return {
    frame,
    win,
    reloadAs(next: Nested) {
      current = next;
      frame.dispatchEvent(new Event('load'));
    },
  };
};

const on = (win: Window) => {
  const name = names.get(win) ?? `w${++counter}`;
  names.set(win, name);
  log.push(`on ${name}`);
  return () => {
    log.push(`off ${name}`);
  };
};

beforeEach(() => {
  log = [];
  counter = 0;
  document.body.innerHTML = '';
});

afterEach(() => stop());

describe('watchOwnFrames', () => {
  it('calls `on` for the frames there now, and for a frame added later or inside a frame', async () => {
    addFrame();
    stop = watchOwnFrames(document, on);
    expect(log).toEqual(['on w1']);
    const later = addFrame();
    await settled();
    addFrame(later.win.document as unknown as Document);
    await settled();
    expect(log).toEqual(['on w1', 'on w2', 'on w3']);
  });

  it('undoes what it did for a frame that loads again, then does it for the new document', () => {
    const first = addFrame();
    stop = watchOwnFrames(document, on);
    first.reloadAs(makeWin());
    expect(log).toEqual(['on w1', 'off w1', 'on w2']);
  });

  it('undoes what it did for a frame taken out of the page, when the page next changes', async () => {
    const gone = addFrame();
    stop = watchOwnFrames(document, on);
    gone.frame.remove();
    await settled();
    addFrame();
    await settled();
    expect(log).toEqual(['on w1', 'off w1', 'on w2']);
  });

  it('follows a frame once however often it is seen, and undoes the inner frames before the outer', async () => {
    const outer = addFrame();
    addFrame(outer.win.document as unknown as Document);
    stop = watchOwnFrames(document, on);
    expect(log).toEqual(['on w1', 'on w2']);
    stop();
    expect(log).toEqual(['on w1', 'on w2', 'off w2', 'off w1']);
    stop();
    expect(log).toEqual(['on w1', 'on w2', 'off w2', 'off w1']);
  });

  it('takes no frame it cannot reach, and stops hearing once stopped', async () => {
    const blocked = addFrame();
    Object.defineProperty(blocked.frame, 'contentWindow', {
      get: () => {
        throw new DOMException('Blocked a frame', 'SecurityError');
      },
    });
    stop = watchOwnFrames(document, on);
    expect(log).toEqual([]);
    stop();
    addFrame();
    await settled();
    expect(log).toEqual([]);
  });

  it('follows frames in an open shadow root', async () => {
    const host = document.createElement('div');
    document.body.append(host);
    const root = host.attachShadow({ mode: 'open' });
    stop = watchOwnFrames(document, on);
    const frame = document.createElement('iframe');
    Object.defineProperty(frame, 'contentWindow', { get: () => makeWin(), configurable: true });
    root.append(frame);
    await settled();
    expect(log).toEqual(['on w1']);
  });

  it('follows at most 200 frames', () => {
    for (let i = 0; i < 205; i++) addFrame();
    stop = watchOwnFrames(document, on);
    expect(log.filter((l) => l.startsWith('on')).length).toBe(200);
  });
});
