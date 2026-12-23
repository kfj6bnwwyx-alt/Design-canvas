import { describe, expect, it } from 'vitest';
import { PageModules } from './pageModules.ts';

function twoPages() {
  const pages = new PageModules();
  pages.note('/home', ['/@vite/client', '/src/main.tsx', '/src/Home.tsx', '/src/home.css']);
  pages.note('/orders?all', ['/@vite/client', '/src/main.tsx', '/src/Orders.tsx']);
  return pages;
}

describe('PageModules.mayShow', () => {
  it('leaves out a page that didn’t load a module another page did', () => {
    const pages = twoPages();
    expect(pages.mayShow(['src/Orders.tsx'], '/home')).toBe(false);
    expect(pages.mayShow(['src/Orders.tsx'], '/orders?all')).toBe(true);
    expect(pages.mayShow(['src/main.tsx'], '/home')).toBe(true);
    expect(pages.mayShow(['src/Orders.tsx', 'src/Home.tsx'], '/home')).toBe(true);
  });

  it('takes anything it can’t be sure of as showing everywhere', () => {
    const pages = twoPages();
    // No names, a file no page loaded, a stylesheet, one of another folder with the same end.
    for (const files of [undefined, ['vite.config.ts'], ['src/New.tsx'], ['src/home.css'], ['Orders.tsx']])
      expect(pages.mayShow(files, '/orders?all'), String(files)).toBe(true);
    // A page that gave no list, or can't any more.
    expect(pages.mayShow(['src/Orders.tsx'], '/other')).toBe(true);
    pages.note('/home', null);
    expect(pages.mayShow(['src/Orders.tsx'], '/home')).toBe(true);
    pages.note('/home', ['/@vite/client']);
    expect(pages.mayShow(['src/Orders.tsx'], '/home')).toBe(true);
  });

  it('adds up what a page’s screens loaded', () => {
    const pages = twoPages();
    pages.note('/home', ['/@vite/client', '/src/Orders.tsx']);
    expect(pages.mayShow(['src/Orders.tsx'], '/home')).toBe(true);
    expect(pages.mayShow(['src/Home.tsx'], '/home')).toBe(true);
  });
});
