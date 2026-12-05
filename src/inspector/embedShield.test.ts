// @vitest-environment happy-dom
import { beforeEach, describe, expect, it } from 'vitest';
import { EmbedShield, embedUnder, isOwnSheet, shieldUntilChosen } from './embedShield.ts';
import { adoptedStyles } from './pageSheets.ts';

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
    const shield = new EmbedShield(document);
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
    const shield = new EmbedShield(document);
    shield.set(true);
    shield.set(true);
    expect(document.adoptedStyleSheets.length).toBe(2);
    shield.set(false);
    expect(document.adoptedStyleSheets).toEqual([page]);
  });

  it('is left out of a snapshot of the page', () => {
    new EmbedShield(document).set(true);
    expect(adoptedStyles(document, location.href)).not.toMatch(/pointer-events/);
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
      new EmbedShield(document),
    );
    expect(rule()).toMatch(/iframe/);
    wheel.setFocus(true);
    expect(rule()).toBe('');
    wheel.setFocus(false);
    expect(rule()).toMatch(/iframe/);
    expect(heard).toEqual([true, false]);
  });
});
