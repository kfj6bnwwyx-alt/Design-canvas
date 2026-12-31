// @vitest-environment happy-dom
import { act } from 'react';
import { afterEach, describe, expect, it, vi } from 'vitest';
import { frameHearing } from './frameHearing.ts';
import { heldScreens } from './heldScreens.ts';
import { handleInspectorMessage, type MessageContext } from './inspectorMessages.ts';
import { missingFonts } from './missingFonts.ts';
import { restingScreens } from './restingScreens.ts';
import { screenLife } from './screenLife.ts';
import { sheetReads } from './sheetReads.ts';
import { renderHook } from './testRender.ts';
import { textHolds } from './textHolds.ts';
import { useFrameStatus } from './useFrameStatus.ts';

const APP = 'http://localhost:4420';

afterEach(() => vi.restoreAllMocks());

describe('screenLife', () => {
  it('tells each part of the moments it has something to do at, in the order listed', () => {
    const said: string[] = [];
    const part = (name: string, moments: ('loaded' | 'leaving' | 'removed')[]) => ({
      name,
      on: Object.fromEntries(moments.map((m) => [m, (id: string) => said.push(`${name} ${m} ${id}`)])),
    });
    const tell = screenLife([part('a', ['loaded', 'removed']), part('b', ['leaving']), part('c', ['loaded'])]);
    tell('loaded', 'f1');
    tell('leaving', 'f1');
    tell('removed', 'f2');
    expect(said).toEqual(['a loaded f1', 'c loaded f1', 'b leaving f1', 'a removed f2']);
  });
});

/** Records what is called on the shell's own stores and on the hooks' parts, by name and in order. */
function recorder() {
  const said: string[] = [];
  const say =
    (name: string) =>
    (...args: unknown[]) =>
      void said.push([name, ...args.filter((a) => a !== undefined)].join(' '));
  vi.spyOn(sheetReads, 'set').mockImplementation(say('sheetReads'));
  vi.spyOn(missingFonts, 'set').mockImplementation(say('missingFonts'));
  vi.spyOn(textHolds, 'forget').mockImplementation(say('textHolds.forget'));
  vi.spyOn(heldScreens, 'set').mockImplementation(say('heldScreens'));
  vi.spyOn(restingScreens, 'pageLoaded').mockImplementation(say('restingScreens.pageLoaded'));
  vi.spyOn(frameHearing, 'heard').mockImplementation(say('frameHearing.heard'));
  return { said, say };
}

describe('a screen’s page has loaded', () => {
  it('clears what the last page left, in this order, before the screen lets go of its element', () => {
    const { said, say } = recorder();
    const ctx = {
      boards: { board: null, pageLoaded: say('sizes'), updateFrame: () => {} },
      commentFlow: { pageLoaded: say('pins') },
      edits: { replay: () => {} },
      selection: { elementSel: null, elementGone: say('elementGone') },
      status: { pageLoaded: say('status') },
      inspectors: { send: () => {} },
      origins: null,
      sendSettings: () => {},
      setPointerOver: say('pointer'),
      working: { pageLoaded: say('working') },
    };
    const ready = { type: 'ready', url: 'about:blank', title: 'Orders' } as const;
    handleInspectorMessage('f1', ready, APP, ctx as unknown as MessageContext);
    expect(said).toEqual([
      'sheetReads f1 ',
      'missingFonts f1 ',
      'pointer f1 false false',
      'textHolds.forget f1',
      'heldScreens f1 false',
      'status f1 Orders',
      'restingScreens.pageLoaded f1',
      'frameHearing.heard f1',
      'sizes f1',
      'pins f1',
      'working f1',
      'elementGone f1',
    ]);
  });
});

describe('a screen’s page is leaving', () => {
  it('is connected no more and holds nothing still, and nothing else is let go of', () => {
    const { said } = recorder();
    const { result, unmount } = renderHook(useFrameStatus);
    act(() => result.current.pageLoaded('f1', 'Orders'));
    act(() => result.current.pageLeaving('f1'));
    expect(said).toEqual(['heldScreens f1 false']);
    expect(result.current.connected).toEqual({ f1: false });
    expect(result.current.titles).toEqual({ f1: 'Orders' });
    unmount();
  });
});

describe('a screen that has left the board', () => {
  it('has nothing left of what its page said: brought back, it isn’t connected until its page says so', () => {
    const { result, unmount } = renderHook(useFrameStatus);
    act(() => {
      result.current.pageLoaded('f1', 'Orders');
      result.current.elementsDetached('f1', ['e1']);
      result.current.pageLoaded('f2', 'Home');
    });
    act(() => result.current.forget('f1'));
    expect(result.current.connected).toEqual({ f2: true });
    expect(result.current.titles).toEqual({ f2: 'Home' });
    expect(Object.keys(result.current.detached)).toEqual(['f2']);
    unmount();
  });
});
