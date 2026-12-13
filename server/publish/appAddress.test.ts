import { describe, expect, it } from 'vitest';
import { appUrl } from './appAddress.ts';

const origin = 'http://localhost:5173';

describe('appUrl in a draft', () => {
  it('takes a path from the root, without its query or fragment', () => {
    expect(appUrl('/assets/app.css?v=3#x', origin)).toBe(`${origin}/assets/app.css`);
  });

  it('takes the app’s own address', () => {
    expect(appUrl(`${origin}/a.png`, origin)).toBe(`${origin}/a.png`);
  });

  it('leaves what a draft can’t have meant as the app’s: its own paths, other sites and ports, data and script', () => {
    for (const v of [
      'a.css',
      './a.css',
      '../a.css',
      '//cdn.example/a.css',
      'https://cdn.example/a.css',
      'http://localhost:4000/a.css',
      'data:image/png;base64,AAAA',
      'javascript:alert(1)',
      '',
    ]) {
      expect(appUrl(v, origin), v).toBeNull();
    }
  });

  it('puts dot segments in order, so a path can’t climb out', () => {
    expect(appUrl('/a/../../b.css', origin)).toBe(`${origin}/b.css`);
  });

  it('refuses an address with a control character or a backslash, which a browser would read differently', () => {
    expect(appUrl('/a\\b.css', origin)).toBeNull();
    expect(appUrl('/a\nb.css', origin)).toBeNull();
    expect(appUrl(`/${'a'.repeat(3000)}`, origin)).toBeNull();
  });
});

describe('appUrl in a stylesheet', () => {
  const base = `${origin}/assets/app.css`;

  it('goes from the stylesheet’s own address', () => {
    expect(appUrl('../fonts/f.woff2', origin, base)).toBe(`${origin}/fonts/f.woff2`);
    expect(appUrl('f.woff2', origin, base)).toBe(`${origin}/assets/f.woff2`);
    expect(appUrl('/root.png', origin, base)).toBe(`${origin}/root.png`);
  });

  it('still leaves another origin alone', () => {
    expect(appUrl('https://cdn.example/f.woff2', origin, base)).toBeNull();
    expect(appUrl('data:image/png;base64,AAAA', origin, base)).toBeNull();
  });
});
