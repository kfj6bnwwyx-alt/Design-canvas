// @vitest-environment happy-dom
import { describe, expect, it, vi } from 'vitest';
import { restScripts } from './pageRest.ts';
import {
  browserOptions,
  collectScript,
  findRects,
  inBrowser,
  reachScript,
  sharedScreenBrowser,
  TO_TOP,
  takeElementPicture,
  wearShadow,
} from './screenshot.ts';

// Playwright turns Chrome's sandbox off unless told otherwise.
it('keeps Chrome in its sandbox', () => {
  expect(browserOptions().chromiumSandbox).toBe(true);
});

it('finds elements by selector, through shadow roots, and gives null for none or a bad selector', () => {
  document.body.innerHTML = '<main><h1 class="title">Hi</h1><x-card></x-card></main>';
  const card = document.querySelector('x-card');
  card?.attachShadow({ mode: 'open' }).append(Object.assign(document.createElement('p'), { className: 'inner' }));
  const [title, inner, missing, bad] = findRects(['main > h1.title', 'x-card >>> p.inner', '.nope', '[[']);
  expect(title).toEqual(expect.objectContaining({ x: expect.any(Number), width: expect.any(Number) }));
  expect(inner).not.toBeNull();
  expect(missing).toBeNull();
  expect(bad).toBeNull();
});

it('puts a stylesheet in the open shadow root its hosts lead to, and none where there is no such root', () => {
  document.body.innerHTML = '<x-card></x-card>';
  const outer = document.querySelector('x-card')?.attachShadow({ mode: 'open' });
  outer?.append(document.createElement('x-tag'));
  const inner = outer?.querySelector('x-tag')?.attachShadow({ mode: 'open' });
  const css = 'b { gap: 1px !important; }';
  const worn = wearShadow([
    { hosts: ['x-card', 'x-tag'], css },
    { hosts: ['x-gone'], css },
    { hosts: ['[['], css },
  ]);
  expect(worn).toBe(1);
  expect(inner?.querySelector('style')?.textContent).toBe(css);
  expect(document.querySelector('style')).toBeNull();
});

it('gives no place to an element that isn’t shown, though it has a box', () => {
  document.body.innerHTML = '<p id="ghost">Hi</p>';
  const ghost = document.getElementById('ghost') as HTMLElement;
  ghost.getBoundingClientRect = () => DOMRect.fromRect({ x: 1, y: 2, width: 3, height: 4 });
  ghost.checkVisibility = () => false;
  expect(findRects(['#ghost'])).toEqual([null]);
});

/** Run as the capture browser runs it: by `eval`, from no scope but the global one. */
// biome-ignore lint/security/noGlobalEval: what the capture browser does with it
const globalEval = eval;

it('runs the capture bundle and asks it for the picture’s elements, as text tsx has nothing to wrap', () => {
  const script = collectScript('var __canvasCapture = { collect: (w, h) => [w, h] };', { width: 390, height: 1600 });
  expect(globalEval(`"use strict";${script}`)).toEqual([390, 1600]);
  expect(globalThis).not.toHaveProperty('__canvasCapture');
});

it('makes a short page reach the bottom of its picture', () => {
  document.documentElement.removeAttribute('style');
  globalEval(reachScript({ width: 390, height: 1600 }));
  expect(document.documentElement.style.getPropertyValue('min-height')).toBe('1600px');
});

it('measures from the top of the page, as the picture is taken, however far the page has scrolled', () => {
  document.body.innerHTML = '<h1>Hi</h1>';
  const h1 = document.querySelector('h1') as HTMLElement;
  h1.getBoundingClientRect = () => DOMRect.fromRect({ x: 10, y: -280, width: 50, height: 20 });
  window.scrollTo(30, 300);
  expect(findRects(['h1'])).toEqual([{ x: 40, y: 20, width: 50, height: 20 }]);
  window.scrollTo(0, 0);
});

it('scrolls to the top before measuring and taking the picture, without a smooth scroll', async () => {
  window.scrollTo(0, 400);
  await globalEval(TO_TOP);
  expect([window.scrollX, window.scrollY]).toEqual([0, 0]);
});

it('looks at the page for what is still arriving: animations that end, not endless ones, and images in the picture', () => {
  const animation = (playState: string, endTime: number) => ({
    playState,
    pending: false,
    effect: { getComputedTiming: () => ({ endTime }) },
  });
  document.body.innerHTML = '<img id="in" alt=""><img id="below" alt="">';
  const place = (id: string, top: number) => {
    const img = document.getElementById(id) as HTMLElement;
    Object.defineProperty(img, 'complete', { value: false });
    img.getBoundingClientRect = () => DOMRect.fromRect({ x: 0, y: top, width: 50, height: 50 });
  };
  place('in', 100);
  place('below', 5000);
  Object.assign(document, {
    images: document.querySelectorAll('img'),
    getAnimations: () => [
      animation('running', 1200),
      animation('running', Number.POSITIVE_INFINITY),
      animation('finished', 1200),
    ],
  });
  const sample = globalEval(restScripts.sample(800)) as Record<string, unknown>;
  expect(sample).toMatchObject({ running: 1, imagesPending: 1, fontsLoading: false });
});

const fakeBrowser = (rect: { x: number; y: number; width: number; height: number } | null) => {
  const captures: unknown[] = [];
  return {
    captures,
    closed: vi.fn(async () => {}),
    browser: {
      capture: async (_url: string, _size: unknown, options: unknown) => {
        captures.push(options);
        return { png: Buffer.from('png'), found: [rect] };
      },
      close: async () => {},
    },
  };
};

describe('the browser a picture was taken in', () => {
  it('is closed once the picture is taken, and the picture doesn’t wait for it', async () => {
    let closing = false;
    const browser = {
      close: () => {
        closing = true;
        return new Promise<void>(() => {});
      },
    };
    const work = vi.fn(async () => {
      expect(closing).toBe(false);
      return 'a picture';
    });
    await expect(inBrowser(browser, work)).resolves.toBe('a picture');
    expect(work).toHaveBeenCalledWith(browser);
    expect(closing).toBe(true);
  });

  it('is closed when none could be taken, and the reason is the picture’s, not the closing’s', async () => {
    const close = vi.fn(async () => {
      throw new Error('already gone');
    });
    const work = async () => {
      throw new Error('no such page');
    };
    await expect(inBrowser({ close }, work)).rejects.toThrow('no such page');
    expect(close).toHaveBeenCalledOnce();
  });
});

describe('pictures of an edited element', () => {
  it('opens one browser for a burst of pictures, and closes it once nobody asks for a while', async () => {
    const f = fakeBrowser({ x: 10, y: 10, width: 50, height: 20 });
    const launch = vi.fn(async () => ({ ...f.browser, close: f.closed }));
    const shared = sharedScreenBrowser(20, launch);
    await Promise.all([takeElementPicture(shared, 'http://x/', '.a'), takeElementPicture(shared, 'http://x/', '.b')]);
    expect(launch).toHaveBeenCalledOnce();
    expect(f.captures).toEqual([
      { find: ['.a'], ofElement: true },
      { find: ['.b'], ofElement: true },
    ]);
    await vi.waitFor(() => expect(f.closed).toHaveBeenCalledOnce());
    await takeElementPicture(shared, 'http://x/', '.a');
    expect(launch).toHaveBeenCalledTimes(2);
    shared.close();
  });

  it('gives nothing for an element the page does not have, or one with no size', async () => {
    for (const rect of [null, { x: 0, y: 0, width: 0, height: 30 }]) {
      const f = fakeBrowser(rect);
      const shared = sharedScreenBrowser(20, async () => ({ ...f.browser, close: f.closed }));
      await expect(takeElementPicture(shared, 'http://x/', '.a')).resolves.toBeNull();
      shared.close();
    }
  });

  it('tries the browser again after a launch that failed', async () => {
    const f = fakeBrowser({ x: 0, y: 0, width: 5, height: 5 });
    const launch = vi
      .fn()
      .mockRejectedValueOnce(new Error('no chrome'))
      .mockResolvedValue({ ...f.browser, close: f.closed });
    const shared = sharedScreenBrowser(20, launch);
    await expect(takeElementPicture(shared, 'http://x/', '.a')).rejects.toThrow('no chrome');
    await expect(takeElementPicture(shared, 'http://x/', '.a')).resolves.toBeInstanceOf(Buffer);
    shared.close();
  });
});
