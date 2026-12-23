import { describe, expect, it, vi } from 'vitest';
import { canvasAddress, type Going, keepInCanvas } from './keepInCanvas.ts';

const SITE = 'https://site.example';
const CANVAS = 'http://localhost:4401';

describe('canvasAddress', () => {
  it("moves the reviewed site's addresses to the canvas, and no other", () => {
    expect(canvasAddress(`${SITE}/a?b=1#c`, SITE, CANVAS)).toBe(`${CANVAS}/a?b=1#c`);
    expect(canvasAddress(`${SITE}//evil.example/x`, SITE, CANVAS)).toBe(`${CANVAS}//evil.example/x`);
    for (const other of ['https://other.example/a', 'http://site.example/a', `${CANVAS}/a`, 'mailto:a', 'nonsense']) {
      expect(canvasAddress(other, SITE, CANVAS)).toBeNull();
    }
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

  it('does nothing in a browser with no Navigation API', () => {
    expect(() => keepInCanvas({ location: { origin: CANVAS, assign() {}, replace() {} } }, SITE)).not.toThrow();
  });
});
