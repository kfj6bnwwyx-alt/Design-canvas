// @vitest-environment happy-dom
import { beforeEach, describe, expect, it } from 'vitest';
import { EmbedShield, embedUnder, isOwnSheet, shieldUntilChosen } from './embedShield.ts';
import { adoptedStyles } from './pageSheets.ts';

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
    expect(rule()).toMatch(/will-change: transform/);
    expect(rule()).not.toMatch(/pointer-events/);
    tick();
    expect(rule()).toMatch(/will-change/);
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
    expect(rule()).not.toMatch(/will-change/);
  });

  it('off while never on changes nothing', () => {
    new EmbedShield(document, () => {
      throw new Error('no frame wanted');
    }).set(false);
    expect(rule()).toBe('');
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
