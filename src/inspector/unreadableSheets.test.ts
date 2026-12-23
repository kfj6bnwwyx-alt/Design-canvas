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
