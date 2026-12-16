// @vitest-environment happy-dom
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { EmbedShield, embedUnder, isOwnSheet, refreshOnPointer, shieldUntilChosen } from './embedShield.ts';
import { MAX_ROOTS } from './openRoots.ts';
import { adoptedStyles } from './pageSheets.ts';
import { ROOTS_KEY } from './shadowWrap.ts';

// Every shield a test starts stops after it, so none goes on watching the page for the next test's roots.
const started = new Set<EmbedShield>();
const set = EmbedShield.prototype.set;
EmbedShield.prototype.set = function (this: EmbedShield, on: boolean) {
  started.add(this);
  set.call(this, on);
};
afterEach(() => {
  for (const shield of started) shield.stop();
  started.clear();
});

/** Frames that come at once. */
const now = (fn: FrameRequestCallback) => fn(0);

const rule = () =>
  document.adoptedStyleSheets
    .filter(isOwnSheet)
    .flatMap((s) => [...s.cssRules].map((r) => r.cssText))
    .join(' ');

describe('EmbedShield', () => {
  beforeEach(() => {
    document.adoptedStyleSheets = [];
  });

  it('takes the pointer from the page’s own frames while on, and gives it back when off', () => {
    const shield = new EmbedShield(document, now);
    shield.set(true);
    expect(rule()).toMatch(/iframe/);
    expect(rule()).toMatch(/embed/);
    expect(rule()).toMatch(/object/);
    expect(rule()).toMatch(/pointer-events: none !important/);
    shield.set(false);
    expect(rule()).toBe('');
  });

  it('leaves the page’s own adopted sheets where they are', () => {
    const page = new CSSStyleSheet();
    page.replaceSync('p { color: red; }');
    document.adoptedStyleSheets = [page];
    const shield = new EmbedShield(document, now);
    shield.set(true);
    shield.set(true);
    expect(document.adoptedStyleSheets.length).toBe(2);
    shield.set(false);
    expect(document.adoptedStyleSheets).toEqual([page]);
  });

  it('when off, has a wheel listener on the page for two frames, so Chrome works out again where a frame’s wheel goes', () => {
    const frames: FrameRequestCallback[] = [];
    const tick = () => frames.shift()?.(0);
    const added: unknown[] = [];
    const removed: unknown[] = [];
    const add = vi.spyOn(document, 'addEventListener').mockImplementation((type, _fn, options) => {
      if (type === 'wheel') added.push(options);
    });
    const remove = vi.spyOn(document, 'removeEventListener').mockImplementation((type, _fn, options) => {
      if (type === 'wheel') removed.push(options);
    });
    const shield = new EmbedShield(document, (fn) => frames.push(fn));
    shield.set(true);
    expect(added).toEqual([]);
    shield.set(false);
    // Not passive: a passive one changes nothing in where Chrome sends the wheel.
    expect(added).toEqual([{ passive: false }]);
    // Only the shield's rule changes in the page's style, and it's gone: nothing that paints.
    expect(rule()).toBe('');
    tick();
    expect(removed).toEqual([]);
    tick();
    expect(removed).toEqual([{ passive: false }]);
    expect(frames).toHaveLength(0);
    add.mockRestore();
    remove.mockRestore();
  });

  it('takes the listener away two frames on even if shielded again before then, and never adds one turning on', () => {
    const frames: FrameRequestCallback[] = [];
    let held = 0;
    const add = vi.spyOn(document, 'addEventListener').mockImplementation((type) => {
      if (type === 'wheel') held++;
    });
    const remove = vi.spyOn(document, 'removeEventListener').mockImplementation((type) => {
      if (type === 'wheel') held--;
    });
    const shield = new EmbedShield(document, (fn) => frames.push(fn));
    shield.set(true);
    shield.set(false);
    shield.set(true);
    expect(rule()).toMatch(/pointer-events: none/);
    while (frames.length) frames.shift()?.(0);
    expect(held).toBe(0);
    add.mockRestore();
    remove.mockRestore();
  });

  it('keeps the page’s copy to the page itself, so a closed root that copies the page’s sheets holds nothing', () => {
    const el = document.createElement('div');
    const root = el.attachShadow({ mode: 'open' });
    document.body.append(el);
    const shield = new EmbedShield(document, now);
    shield.set(true);
    // Inside a shadow root \`:root\` matches nothing, so the page's sheet copied into one (open or closed) is inert there.
    expect(rule()).toMatch(/^:root :is\(iframe, embed, object\) \{ pointer-events: none !important; \}$/);
    const own = root.adoptedStyleSheets.filter(isOwnSheet).flatMap((s) => [...s.cssRules].map((r) => r.cssText));
    // An open root gets a sheet of its own, with a selector that works inside it.
    expect(own).toEqual(['iframe, embed, object { pointer-events: none !important; }']);
    shield.set(false);
    expect(root.adoptedStyleSheets.filter(isOwnSheet)).toHaveLength(0);
    el.remove();
  });

  it('finishes the frames’ own transitions of what it sets, each time it changes', () => {
    const finished: string[] = [];
    const frame = document.body.appendChild(document.createElement('embed'));
    Object.defineProperty(frame, 'getAnimations', {
      configurable: true,
      value: () => [
        { transitionProperty: 'pointer-events', finish: () => finished.push('pointer-events') },
        { transitionProperty: 'opacity', finish: () => finished.push('opacity') },
      ],
    });
    const frames: FrameRequestCallback[] = [];
    const shield = new EmbedShield(document, (fn) => frames.push(fn));
    shield.set(true);
    expect(finished).toEqual(['pointer-events']);
    shield.set(false);
    expect(finished).toEqual(['pointer-events', 'pointer-events']);
    while (frames.length) frames.shift()?.(0);
    // Nothing changed, nothing finished.
    shield.refresh();
    expect(finished).toEqual(['pointer-events', 'pointer-events']);
    frame.remove();
  });

  it('off while never on changes nothing', () => {
    const shield = new EmbedShield(document, () => {
      throw new Error('no frame wanted');
    });
    shield.set(false);
    expect(rule()).toBe('');
    shield.stop();
  });

  it('is left out of a snapshot of the page', () => {
    new EmbedShield(document).set(true);
    expect(adoptedStyles(document, location.href)).not.toMatch(/pointer-events/);
  });
});

describe('a frame inside a component’s own tree (an open shadow root)', () => {
  const shielded = (root: DocumentOrShadowRoot) =>
    root.adoptedStyleSheets
      .filter(isOwnSheet)
      .some((sheet) => [...sheet.cssRules].some((r) => r.cssText.includes('pointer-events')));
  const host = (html = '<embed>') => {
    const el = document.createElement('div');
    el.attachShadow({ mode: 'open' }).innerHTML = html;
    return el;
  };
  const settle = () => new Promise((r) => setTimeout(r, 0));

  beforeEach(() => {
    document.body.innerHTML = '';
    document.adoptedStyleSheets = [];
  });

  it('is shielded with the page’s frames and let go with them', () => {
    const el = host();
    document.body.append(el);
    const shield = new EmbedShield(document, now);
    shield.set(true);
    expect(shielded(el.shadowRoot as ShadowRoot)).toBe(true);
    shield.set(false);
    expect(shielded(el.shadowRoot as ShadowRoot)).toBe(false);
    shield.stop();
  });

  it('is shielded when the component comes into the page later, and so is one inside it', async () => {
    const shield = new EmbedShield(document, now);
    shield.set(true);
    const outer = host('<section></section>');
    const inner = host();
    outer.shadowRoot?.querySelector('section')?.append(inner);
    const wrap = document.createElement('main');
    wrap.append(outer);
    document.body.append(wrap);
    await settle();
    expect(shielded(outer.shadowRoot as ShadowRoot)).toBe(true);
    expect(shielded(inner.shadowRoot as ShadowRoot)).toBe(true);
    shield.stop();
  });
});

describe('a page that sets its own sheets', () => {
  beforeEach(() => {
    document.body.innerHTML = '';
    document.adoptedStyleSheets = [];
  });

  it('has the shield put back where it dropped it, in the page and in a component', () => {
    const el = document.createElement('div');
    const root = el.attachShadow({ mode: 'open' });
    document.body.append(el);
    const shield = new EmbedShield(document, now);
    shield.set(true);
    const mine = new CSSStyleSheet();
    document.adoptedStyleSheets = [mine];
    root.adoptedStyleSheets = [mine];
    shield.refresh();
    expect(document.adoptedStyleSheets.filter(isOwnSheet)).toHaveLength(1);
    expect(root.adoptedStyleSheets.filter(isOwnSheet)).toHaveLength(1);
    expect(document.adoptedStyleSheets[0]).toBe(mine);
    shield.stop();
  });
});

describe('roots the early script heard made', () => {
  beforeEach(() => {
    document.body.innerHTML = '';
    document.adoptedStyleSheets = [];
  });

  it('are shielded, including one made after, and nothing that isn’t a root', async () => {
    let tell: (root: ShadowRoot) => void = () => {};
    const early = document.createElement('div').attachShadow({ mode: 'open' });
    Object.defineProperty(window, ROOTS_KEY, {
      configurable: true,
      value: {
        take: (fn: (root: ShadowRoot) => void) => {
          tell = fn;
          fn(early);
          fn({ adoptedStyleSheets: [] } as unknown as ShadowRoot);
        },
      },
    });
    const shield = new EmbedShield(document, now);
    shield.set(true);
    expect(early.adoptedStyleSheets.filter(isOwnSheet)).toHaveLength(1);
    const late = document.createElement('div').attachShadow({ mode: 'open' });
    tell(late);
    // A component (lit) sets its root's sheets right after making it.
    late.adoptedStyleSheets = [new CSSStyleSheet()];
    await Promise.resolve();
    expect(late.adoptedStyleSheets.filter(isOwnSheet)).toHaveLength(1);
    expect(late.adoptedStyleSheets).toHaveLength(2);
    shield.stop();
  });
});

describe('roots the early script never heard made', () => {
  const shielded = (root: DocumentOrShadowRoot | null | undefined) =>
    (root?.adoptedStyleSheets ?? []).filter(isOwnSheet).length === 1;
  const settle = () => new Promise((r) => setTimeout(r, 0));

  beforeEach(() => {
    document.body.innerHTML = '';
    document.adoptedStyleSheets = [];
    // The early script is there, but tells of nothing: these roots weren't made by \`attachShadow\`.
    Object.defineProperty(window, ROOTS_KEY, { configurable: true, value: { take: () => {} } });
  });

  it('are shielded as they come into the page: a declarative root, and a copy of a clonable one', async () => {
    const shield = new EmbedShield(document, now);
    shield.set(true);
    // What a \`<template shadowrootmode>\` streamed in or \`setHTMLUnsafe\` leaves: a root nothing called for.
    const declared = document.createElement('div');
    Element.prototype.attachShadow.call(declared, { mode: 'open' }).innerHTML = '<embed>';
    const source = document.createElement('div');
    source.attachShadow({ mode: 'open', clonable: true } as ShadowRootInit).innerHTML = '<embed>';
    const copy = source.cloneNode(true) as Element;
    document.body.append(declared, copy);
    await settle();
    expect(shielded(declared.shadowRoot)).toBe(true);
    expect(copy.shadowRoot?.querySelector('embed')).not.toBeNull();
    expect(shielded(copy.shadowRoot)).toBe(true);
    shield.set(false);
    expect(shielded(declared.shadowRoot)).toBe(false);
    expect(shielded(copy.shadowRoot)).toBe(false);
    shield.stop();
  });
});

describe('a root out of the page while the shield is full', () => {
  const shielded = (root: DocumentOrShadowRoot | null | undefined) =>
    (root?.adoptedStyleSheets ?? []).filter(isOwnSheet).length === 1;
  const settle = () => new Promise((r) => setTimeout(r, 0));

  beforeEach(() => {
    document.body.innerHTML = '';
    document.adoptedStyleSheets = [];
  });

  it('has the shield taken off as it’s let go, and is shielded again if it comes back', async () => {
    const shield = new EmbedShield(document, now);
    shield.set(true);
    const away = document.createElement('div');
    away.attachShadow({ mode: 'open' }).innerHTML = '<embed>';
    document.body.append(away);
    await settle();
    expect(shielded(away.shadowRoot)).toBe(true);
    away.remove();
    const many = document.createElement('div');
    for (let i = 0; i < MAX_ROOTS; i++) many.appendChild(document.createElement('span')).attachShadow({ mode: 'open' });
    document.body.append(many);
    await settle();
    // Let go to make room: it keeps nothing of the shield's, so its frames aren't held after the screen is chosen.
    expect(shielded(away.shadowRoot)).toBe(false);
    many.remove();
    document.body.append(away);
    await settle();
    expect(shielded(away.shadowRoot)).toBe(true);
    shield.set(false);
    expect(shielded(away.shadowRoot)).toBe(false);
    shield.stop();
  });
});

describe('refreshOnPointer', () => {
  let refreshed = 0;
  let clock = 1000;
  let stop: () => void;
  beforeEach(() => {
    vi.useFakeTimers();
    refreshed = 0;
    clock = 1000;
    stop = refreshOnPointer(
      {
        refresh: () => {
          refreshed++;
        },
      },
      window,
      () => clock,
    );
  });
  afterEach(() => {
    stop();
    vi.useRealTimers();
  });
  const over = () => window.dispatchEvent(new PointerEvent('pointerover'));
  const move = () => window.dispatchEvent(new PointerEvent('pointermove'));
  const pass = (ms: number) => {
    clock += ms;
    vi.advanceTimersByTime(ms);
  };

  it('puts the shield back as the pointer comes over, at most every so often', () => {
    over();
    over();
    expect(refreshed).toBe(1);
  });

  it('puts it back on a move, for a pointer that rests in one element and sends no over', () => {
    move();
    expect(refreshed).toBe(1);
  });

  it('acts once the window has passed on what it held back, once however many came', () => {
    over();
    pass(100);
    over();
    move();
    move();
    expect(refreshed).toBe(1);
    pass(149);
    expect(refreshed).toBe(1);
    pass(1);
    expect(refreshed).toBe(2);
    pass(1000);
    expect(refreshed).toBe(2);
  });

  it('starts the window again from the held-back refresh', () => {
    over();
    pass(100);
    over();
    pass(150);
    expect(refreshed).toBe(2);
    move();
    expect(refreshed).toBe(2);
    pass(250);
    expect(refreshed).toBe(3);
  });

  it('does nothing after it is stopped, with a refresh waiting or not', () => {
    over();
    pass(100);
    move();
    stop();
    pass(500);
    move();
    over();
    expect(refreshed).toBe(1);
  });
});

describe('embedUnder', () => {
  const place = (el: Element, r: { x: number; y: number; w: number; h: number }) => {
    el.getBoundingClientRect = () => new DOMRect(r.x, r.y, r.w, r.h);
  };

  it('finds the frame at the point inside what the pointer landed on, for a frame that takes no pointer', () => {
    document.body.innerHTML = '<div id="box"><p>text</p><embed></div>';
    const box = document.getElementById('box') as HTMLElement;
    const frame = document.querySelector('embed') as HTMLElement;
    place(box, { x: 0, y: 0, w: 400, h: 400 });
    place(frame, { x: 10, y: 100, w: 300, h: 150 });
    expect(embedUnder(box, 50, 150)).toBe(frame);
    expect(embedUnder(box, 50, 20)).toBe(box);
  });

  it('leaves anything else as it is', () => {
    document.body.innerHTML = '<p id="p">text</p>';
    const p = document.getElementById('p') as HTMLElement;
    expect(embedUnder(p, 1, 1)).toBe(p);
  });
});

describe('shieldUntilChosen', () => {
  beforeEach(() => {
    document.adoptedStyleSheets = [];
  });

  it('shields the frames until the board chooses the screen, and again once it lets go, passing the choice on', () => {
    const heard: boolean[] = [];
    const wheel = shieldUntilChosen(
      { setFocus: (f) => heard.push(f), boardWheel: () => {}, scrollOn: () => {} },
      new EmbedShield(document, now),
    );
    expect(rule()).toMatch(/iframe/);
    wheel.setFocus(true);
    expect(rule()).toBe('');
    wheel.setFocus(false);
    expect(rule()).toMatch(/iframe/);
    expect(heard).toEqual([true, false]);
  });
});
