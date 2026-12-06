// @vitest-environment happy-dom
import { afterEach, beforeEach, describe, expect, it } from 'vitest';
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

  it('when off, gives the frames a layer for two frames, so Chrome hands their wheel to them again, then nothing', () => {
    const frames: FrameRequestCallback[] = [];
    const tick = () => frames.shift()?.(0);
    const shield = new EmbedShield(document, (fn) => frames.push(fn));
    shield.set(true);
    shield.set(false);
    expect(rule()).toMatch(/contain: paint/);
    expect(rule()).not.toMatch(/pointer-events/);
    tick();
    expect(rule()).toMatch(/contain/);
    tick();
    expect(rule()).toBe('');
    expect(frames).toHaveLength(0);
  });

  it('on again before the two frames are up, drops the layer and shields', () => {
    const frames: FrameRequestCallback[] = [];
    const shield = new EmbedShield(document, (fn) => frames.push(fn));
    shield.set(true);
    shield.set(false);
    shield.set(true);
    while (frames.length) frames.shift()?.(0);
    expect(rule()).toMatch(/pointer-events: none/);
    expect(rule()).not.toMatch(/contain/);
  });

  it('gives way to anything the page says of its frames, and changes nothing that shows or that can be animated', () => {
    const shield = new EmbedShield(document, () => {});
    shield.set(true);
    shield.set(false);
    shield.stop();
    const layer = document.adoptedStyleSheets.filter(isOwnSheet).flatMap((s) => [...s.cssRules]);
    expect(layer).toHaveLength(1);
    const style = (layer[0] as CSSStyleRule).cssText;
    // No specificity: the page's own rule for its frames wins, and so does its own value for the property.
    expect(style).toMatch(/^:where\(iframe, embed, object\)/);
    // `contain` is never animated, so a page's `transition: all` starts nothing; and it neither filters nor fades.
    expect(style).not.toMatch(/filter|opacity|clip-path|transform/);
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

describe('shieldUntilChosen, with the pointer over the page', () => {
  it('puts the shield back, at most every so often', () => {
    document.adoptedStyleSheets = [];
    let refreshed = 0;
    const shield = new EmbedShield(document, now);
    shield.refresh = () => {
      refreshed++;
    };
    const stop = refreshOnPointer(shield, window, () => 1000);
    window.dispatchEvent(new PointerEvent('pointerover'));
    window.dispatchEvent(new PointerEvent('pointerover'));
    expect(refreshed).toBe(1);
    stop();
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
      { setFocus: (f) => heard.push(f), boardWheel: () => {} },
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
