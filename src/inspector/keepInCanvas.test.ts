import { describe, expect, it, vi } from 'vitest';
import { type Going, keepInCanvas } from './keepInCanvas.ts';
import { canvasAddress, openedAddress } from './reviewedSite.ts';

const SITE = 'https://site.example';
const CANVAS = 'http://localhost:4401';

describe('canvasAddress', () => {
  it("moves the reviewed site's addresses to the canvas, and no other", () => {
    expect(canvasAddress(`${SITE}/a?b=1#c`, SITE, CANVAS)).toBe(`${CANVAS}/a?b=1#c`);
    expect(canvasAddress(`${SITE}//evil.example/x`, SITE, CANVAS)).toBe(`${CANVAS}//evil.example/x`);
    for (const other of [
      'https://other.example/a',
      'https://docs.site.example/a',
      'https://site.example:8443/a',
      `${CANVAS}/a`,
      'mailto:a',
      'nonsense',
    ]) {
      expect(canvasAddress(other, SITE, CANVAS)).toBeNull();
    }
  });
});

describe('the site under its other addresses', () => {
  it('takes www. and either of http and https as the site', () => {
    expect(canvasAddress('http://site.example/a', SITE, CANVAS)).toBe(`${CANVAS}/a`);
    expect(canvasAddress('https://www.site.example/a', SITE, CANVAS)).toBe(`${CANVAS}/a`);
    expect(canvasAddress('https://site.example/a', 'https://www.site.example', CANVAS)).toBe(`${CANVAS}/a`);
  });

  it('reads a relative address of a window or link as the canvas’s own', () => {
    expect(openedAddress('/a?b', `${CANVAS}/x`, SITE, CANVAS)).toBe(`${CANVAS}/a?b`);
    expect(openedAddress('a', 'https://other.example/x/', SITE, CANVAS)).toBeNull();
  });
});

describe('keepInCanvas', () => {
  function hear(going: Partial<Going>) {
    const location = { origin: CANVAS, assign: vi.fn(), replace: vi.fn() };
    let listener: (event: Going) => void = () => {};
    keepInCanvas({ location, navigation: { addEventListener: (_, l) => (listener = l) } }, SITE);
    const event = {
      destination: { url: `${SITE}/a` },
      cancelable: true,
      formData: null,
      downloadRequest: null,
      navigationType: 'push',
      preventDefault: vi.fn(),
      ...going,
    };
    listener(event);
    return { location, event };
  }

  it('calls a navigation off and makes it again, as the same kind', () => {
    expect(hear({}).location.assign).toHaveBeenCalledWith(`${CANVAS}/a`);
    expect(hear({ navigationType: 'replace' }).location.replace).toHaveBeenCalledWith(`${CANVAS}/a`);
  });

  it("leaves alone what it can't make again", () => {
    for (const going of [{ cancelable: false }, { formData: new FormData() }, { downloadRequest: '' }]) {
      const { event, location } = hear(going);
      expect(event.preventDefault).not.toHaveBeenCalled();
      expect(location.assign).not.toHaveBeenCalled();
    }
  });

  it('does not go again to where a loading page already is', () => {
    const going = { navigationType: 'replace' };
    const location = { origin: CANVAS, href: `${CANVAS}/a`, assign: vi.fn(), replace: vi.fn() };
    let listener: (event: Going) => void = () => {};
    const state = { readyState: 'loading' as DocumentReadyState };
    keepInCanvas({ location, document: state, navigation: { addEventListener: (_, l) => (listener = l) } }, SITE);
    const event = { destination: { url: `${SITE}/a` }, cancelable: true, formData: null, downloadRequest: null };
    const preventDefault = vi.fn();
    listener({ ...event, ...going, preventDefault });
    expect(preventDefault).toHaveBeenCalled();
    expect(location.replace).not.toHaveBeenCalled();
    state.readyState = 'complete';
    listener({ ...event, ...going, preventDefault });
    expect(location.replace).toHaveBeenCalledWith(`${CANVAS}/a`);
  });

  it('does nothing in a browser with no Navigation API', () => {
    expect(() => keepInCanvas({ location: { origin: CANVAS, assign() {}, replace() {} } }, SITE)).not.toThrow();
  });
});
