import { describe, expect, it } from 'vitest';
import { unreadableHosts } from './unreadableSheets.ts';

const sheet = (href: string | null, readable: boolean) => ({
  href,
  disabled: false,
  get cssRules() {
    if (!readable) throw new Error('SecurityError');
    return [];
  },
});

const doc = (...sheets: ReturnType<typeof sheet>[]) =>
  ({
    styleSheets: sheets,
    adoptedStyleSheets: [],
    location: { href: 'http://localhost:4421/cdn.html' },
  }) as unknown as Document;

describe('unreadableHosts', () => {
  it('names the host of another origin’s sheet that can’t be read, once, and no path', () => {
    const page = doc(
      sheet('https://cdn.example.test/npm/bootstrap.min.css?secret=1', false),
      sheet('https://cdn.example.test/other.css', false),
      sheet('http://127.0.0.1:5176/cdn.css', false),
    );
    expect(unreadableHosts(page)).toEqual(['cdn.example.test', '127.0.0.1:5176']);
  });

  it('leaves out a sheet that can be read, the page’s own, and a style element', () => {
    const page = doc(
      sheet('https://cdn.example.test/ok.css', true),
      sheet('http://localhost:4421/own.css', false),
      sheet(null, false),
    );
    expect(unreadableHosts(page)).toEqual([]);
  });

  it('names at most five hosts', () => {
    const page = doc(...[1, 2, 3, 4, 5, 6, 7].map((n) => sheet(`https://h${n}.test/a.css`, false)));
    expect(unreadableHosts(page)).toHaveLength(5);
  });
});

describe('unreadableHosts, through @import', () => {
  const importing = (href: string | null, ...children: ReturnType<typeof sheet>[]) => ({
    href,
    disabled: false,
    cssRules: children.map((styleSheet) => ({ styleSheet })),
  });

  it('names the host of a sheet imported from another origin, however deep, and follows only so far', () => {
    const own = 'http://localhost:4421/own.css';
    const page = doc(
      importing(null, sheet('https://fonts.example.test/a.css', false)) as never,
      importing(own, importing(own, sheet('https://deep.example.test/b.css', false)) as never) as never,
    );
    expect(unreadableHosts(page)).toEqual(['fonts.example.test', 'deep.example.test']);
  });

  it('leaves out an imported sheet that can be read, or that didn’t load', () => {
    const page = doc(
      importing(null, sheet('https://cdn.example.test/ok.css', true)) as never,
      { href: null, disabled: false, cssRules: [{ styleSheet: null }] } as never,
    );
    expect(unreadableHosts(page)).toEqual([]);
  });

  it('ends a circle of imports', () => {
    const circle = { href: null, disabled: false, cssRules: [] as unknown[] };
    circle.cssRules.push({ styleSheet: circle });
    expect(unreadableHosts(doc(circle as never))).toEqual([]);
  });
});
