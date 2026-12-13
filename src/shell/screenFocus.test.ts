// @vitest-environment happy-dom
import { describe, expect, it, vi } from 'vitest';
import {
  chosenByClick,
  commentChoice,
  focusedScreen,
  iframeOfScreen,
  letGoOnEscape,
  pressLetsGo,
  ScreenPresses,
  screenOfIframe,
  screenToFocus,
  stillClickedInto,
} from './screenFocus.ts';

describe('focusedScreen', () => {
  it('is the selection’s screen, whatever was clicked into, outside Interact mode', () => {
    expect(focusedScreen('f1', 'inspect', 'f2')).toBe('f1');
    expect(focusedScreen(null, 'comment', 'f2')).toBeNull();
  });

  it('is the screen clicked into in Interact mode, else the selection’s', () => {
    expect(focusedScreen('f1', 'interact', 'f2')).toBe('f2');
    expect(focusedScreen('f1', 'interact', null)).toBe('f1');
    expect(focusedScreen(null, 'interact', null)).toBeNull();
  });
});

describe('focusedScreen in Comment mode', () => {
  it('is the screen a comment was dropped in, else the selection’s, and only in Comment mode', () => {
    expect(focusedScreen(null, 'comment', null, 'f3')).toBe('f3');
    expect(focusedScreen('f1', 'comment', null, 'f3')).toBe('f3');
    expect(focusedScreen('f1', 'comment', null, null)).toBe('f1');
    expect(focusedScreen('f1', 'inspect', null, 'f3')).toBe('f1');
    expect(focusedScreen(null, 'interact', null, 'f3')).toBeNull();
  });
});

describe('screenOfIframe', () => {
  it('reads the screen from the iframe’s board item', () => {
    document.body.innerHTML = `
      <div data-canvas-item="frame:f_7"><iframe id="page"></iframe></div>
      <div data-canvas-item="note:n1"><textarea id="field"></textarea></div>`;
    expect(screenOfIframe(document.getElementById('page'))).toBe('f_7');
    expect(screenOfIframe(document.getElementById('field'))).toBeNull();
    expect(screenOfIframe(document.body)).toBeNull();
    expect(screenOfIframe(null)).toBeNull();
  });
});

describe('pressLetsGo', () => {
  const press = (target: EventTarget | null, button = 0, isTrusted = true) =>
    pressLetsGo({ target, button, isTrusted });

  it('is a real primary press on the board', () => {
    document.body.innerHTML = `
      <main class="stage" id="stage"><div id="card"></div></main>
      <main class="stage can-pan" id="panning"></main>
      <aside id="panel"></aside>`;
    const $ = (id: string) => document.getElementById(id);
    expect(press($('stage'))).toBe(true);
    expect(press($('card'))).toBe(true);
    expect(press($('stage'), 1)).toBe(false);
    expect(press($('stage'), 0, false)).toBe(false);
    expect(press($('panning'))).toBe(false);
    expect(press($('panel'))).toBe(false);
  });
});

describe('chosenByClick', () => {
  it('chooses the screen focus went into only just after a real press in it', () => {
    expect(chosenByClick('f1', { frameId: 'f1', at: 1000 }, 1200)).toBe(true);
    expect(chosenByClick('f1', { frameId: 'f2', at: 1000 }, 1200)).toBe(false);
    expect(chosenByClick('f1', null, 1200)).toBe(false);
    // A page that focuses itself long after the last press, as on a reload.
    expect(chosenByClick('f1', { frameId: 'f1', at: 1000 }, 5000)).toBe(false);
    expect(chosenByClick(null, { frameId: 'f1', at: 1000 }, 1200)).toBe(false);
  });
});

describe('ScreenPresses', () => {
  it('takes a press only from the screen the board sees the pointer on, and says so', () => {
    const presses = new ScreenPresses((el) => el?.id === 'on');
    const heard: string[] = [];
    presses.subscribe(() => heard.push(presses.last?.frameId ?? ''));
    presses.pressed('f2', Object.assign(document.createElement('div'), { id: 'off' }), 10);
    expect(presses.last).toBeNull();
    presses.pressed('f1', Object.assign(document.createElement('div'), { id: 'on' }), 20);
    expect(presses.last).toEqual({ frameId: 'f1', at: 20 });
    expect(heard).toEqual(['f1']);
  });
});

describe('ScreenPresses.chose', () => {
  it('takes a press the board saw itself, with no pointer to check', () => {
    const presses = new ScreenPresses(() => false);
    const heard = vi.fn();
    presses.subscribe(heard);
    presses.chose('f1', 5);
    expect(presses.last).toEqual({ frameId: 'f1', at: 5 });
    expect(heard).toHaveBeenCalledOnce();
  });
});

describe('ScreenPresses.forget', () => {
  it('lets go of the last press and says so once', () => {
    const presses = new ScreenPresses(() => false);
    presses.chose('f1', 5);
    const heard = vi.fn();
    presses.subscribe(heard);
    presses.forget();
    presses.forget();
    expect(presses.last).toBeNull();
    expect(heard).toHaveBeenCalledOnce();
  });
});

describe('commentChoice', () => {
  it('chooses the screen only while Comment is the tool', () => {
    expect(commentChoice({ frameId: 'f1', at: 1 }, 'comment')).toBe('f1');
    expect(commentChoice({ frameId: 'f1', at: 1 }, 'inspect')).toBeNull();
    expect(commentChoice(null, 'comment')).toBeNull();
  });
});

describe('screenToFocus', () => {
  const press = { frameId: 'a', at: 0 };

  it('is the pressed screen in Interact when focus didn’t go into it (the page kept it, or the press was in a frame of its own)', () => {
    expect(screenToFocus(press, null, 'interact')).toBe('a');
    expect(screenToFocus(press, 'b', 'interact')).toBe('a');
  });

  it('is none when focus went in, outside Interact (a press there selects), or with no press', () => {
    expect(screenToFocus(press, 'a', 'interact')).toBe(null);
    expect(screenToFocus(press, null, 'inspect')).toBe(null);
    expect(screenToFocus(press, null, 'comment')).toBe(null);
    expect(screenToFocus(null, null, 'interact')).toBe(null);
  });
});

describe('iframeOfScreen', () => {
  it('finds the screen’s iframe on the board, whatever its id holds', () => {
    document.body.innerHTML = '<div data-canvas-item="frame:a&quot;b"><iframe></iframe></div>';
    expect(iframeOfScreen('a"b')).toBe(document.querySelector('iframe'));
    expect(iframeOfScreen('c')).toBe(null);
  });
});

describe('letGoOnEscape', () => {
  it('blurs the screen focus is in and lets go as Esc on the board does', () => {
    document.body.innerHTML = '<button id="b"></button>';
    const frame = document.createElement('button');
    document.body.append(frame);
    frame.focus();
    const ran: string[] = [];
    letGoOnEscape(frame, (a) => ran.push(a));
    expect(document.activeElement).not.toBe(frame);
    expect(ran).toEqual(['deselect']);
  });

  it('does nothing for a screen focus isn’t in: its page can’t have had a real Escape', () => {
    document.body.innerHTML = '<button id="b"></button><button id="other"></button>';
    const frame = document.getElementById('b') as HTMLElement;
    (document.getElementById('other') as HTMLElement).focus();
    const ran: string[] = [];
    letGoOnEscape(frame, (a) => ran.push(a));
    letGoOnEscape(undefined, (a) => ran.push(a));
    expect(ran).toEqual([]);
  });
});

describe('stillClickedInto', () => {
  it('keeps a screen that is still on the board', () => {
    expect(stillClickedInto('a', [{ id: 'a' }, { id: 'b' }])).toBe('a');
  });

  it('lets go of one taken off the board, and of none', () => {
    expect(stillClickedInto('a', [{ id: 'b' }])).toBeNull();
    expect(stillClickedInto(null, [{ id: 'b' }])).toBeNull();
    expect(stillClickedInto('a', [])).toBeNull();
  });
});
