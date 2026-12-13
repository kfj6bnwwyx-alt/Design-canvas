import { describe, expect, it } from 'vitest';
import { cssRefs, MAX_CSS_READ, rewriteCss } from './cssRefs.ts';

describe('cssRefs', () => {
  it('finds url() in its three forms, and @import in its two', () => {
    const css = `a{background:url(/a.png)} b{background:url( "/b.png" )} c{background:url('/c.png')}
      @import "/d.css"; @import url(/e.css); @import url('/f.css');`;
    expect(cssRefs(css).map((r) => [r.kind, r.value])).toEqual([
      ['url', '/a.png'],
      ['url', '/b.png'],
      ['url', '/c.png'],
      ['import', '/d.css'],
      ['import', '/e.css'],
      ['import', '/f.css'],
    ]);
  });

  it('gives where each address is, so it can be replaced alone', () => {
    const css = 'a{background:url("/a.png")}';
    const [ref] = cssRefs(css);
    expect(css.slice(ref.start, ref.end)).toBe('/a.png');
  });

  it('reads nothing in a comment, and skips an address with an escape or nothing in it', () => {
    expect(cssRefs('/* url(/x.png) */ a{background:url("")} b{background:url(/a\\ b.png)}')).toEqual([]);
  });

  it('reads past a data address as one address', () => {
    expect(cssRefs('a{background:url(data:image/png;base64,AAAA)}').map((r) => r.value)).toEqual([
      'data:image/png;base64,AAAA',
    ]);
  });

  it('reads nothing after a comment that never ends, and takes no time over many of them', () => {
    expect(cssRefs('a{background:url(/a.png)} /* b{background:url(/b.png)}').map((r) => r.value)).toEqual(['/a.png']);
    expect(cssRefs('/* x */ a{background:url(/a.png)}').map((r) => r.value)).toEqual(['/a.png']);
    const started = performance.now();
    expect(cssRefs('/*'.repeat(MAX_CSS_READ / 2))).toEqual([]);
    expect(performance.now() - started).toBeLessThan(1000);
  });

  it('reads nothing of a stylesheet over the limit', () => {
    expect(cssRefs(`a{background:url(/a.png)}${' '.repeat(MAX_CSS_READ)}`)).toEqual([]);
  });
});

describe('rewriteCss', () => {
  const css = 'a{background:url(/a.png)} @import "/b.css"; c{background:url("/c.png") }';

  it('replaces the addresses it has an answer for and leaves the rest as they were', () => {
    const out = rewriteCss(css, (r) => (r.value === '/a.png' ? 'x.png' : r.value === '/b.css' ? 'y.css' : null));
    expect(out).toBe('a{background:url(x.png)} @import "y.css"; c{background:url("/c.png") }');
  });

  it('is the same text when nothing is replaced', () => {
    expect(rewriteCss(css, () => null)).toBe(css);
  });
});
