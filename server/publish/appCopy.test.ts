import { describe, expect, it } from 'vitest';
import { APP_LIMITS, appCopier } from './appCopy.ts';
import type { AppFetch } from './appFetch.ts';
import { withAppFiles } from './draftApp.ts';

const TARGET = 'http://localhost:5173';
const bytes = (s: string) => new TextEncoder().encode(s);

/** A fake app: files by path, and what was asked of it. */
function app(files: Record<string, { type: string; body: string }>) {
  const asked: string[] = [];
  const fetchApp: AppFetch = async (url) => {
    asked.push(url);
    const file = files[new URL(url).pathname];
    return file ? { type: file.type, bytes: bytes(file.body) } : { why: 'the app answered 404' };
  };
  return { fetchApp, asked };
}

const FILES = {
  '/assets/app.css': {
    type: 'text/css; charset=utf-8',
    body: '@font-face{src:url(../fonts/f.woff2)} a{background:url("/img/bg.png?v=2")} b{background:url(/img/mark.svg)} @import "/assets/more.css";',
  },
  '/fonts/f.woff2': { type: 'font/woff2', body: 'FONT' },
  '/img/bg.png': { type: 'image/png', body: 'PNG' },
  '/img/mark.svg': { type: 'image/svg+xml', body: '<svg xmlns="http://www.w3.org/2000/svg"/>' },
  '/assets/more.css': { type: 'text/css', body: 'c{color:red}' },
  '/logo.png': { type: 'image/png', body: 'LOGO' },
  '/icon.svg': { type: 'image/svg+xml', body: '<svg/>' },
};

describe('copying the app’s files for a draft', () => {
  it('copies nothing from a target that isn’t this machine, even one on the local network', async () => {
    const source = '<link rel="stylesheet" href="/assets/app.css"><img src="/logo.png">';
    for (const target of [
      'http://192.168.1.20:3000',
      'http://169.254.169.254',
      'http://printer.local',
      'https://example.com',
    ]) {
      const { fetchApp, asked } = app(FILES);
      expect(await withAppFiles(source, appCopier(target, fetchApp))).toBe(source);
      expect(asked).toEqual([]);
    }
  });

  it('copies the stylesheet, what it names and the draft’s images, and points the draft at them', async () => {
    const { fetchApp } = app(FILES);
    const copier = appCopier(TARGET, fetchApp);
    const html = await withAppFiles(
      '<!doctype html><html><head><link rel="stylesheet" href="/assets/app.css?t=1"></head><body><img src="/logo.png"></body></html>',
      copier,
    );
    const { files, notices } = copier.result();
    const names = [...files.keys()];
    expect(names.every((n) => /^app\/[0-9a-f]{16}\.(css|woff2|png)$/.test(n))).toBe(true);
    expect(names).toHaveLength(4);
    expect(html).not.toContain('/assets/app.css');
    expect(html).toMatch(/href="\.\.\/app\/[0-9a-f]{16}\.css"/);
    expect(html).toMatch(/src="\.\.\/app\/[0-9a-f]{16}\.png"/);
    // The stylesheet's addresses point beside it; the SVG is inside it, as an image; what it imports is not followed.
    const css = [...files.entries()].find(([n]) => n.endsWith('.css'));
    const text = new TextDecoder().decode(css?.[1]);
    expect(text).toMatch(/src:url\([0-9a-f]{16}\.woff2\)/);
    expect(text).toMatch(/url\("[0-9a-f]{16}\.png"\)/);
    expect(text).toContain('url(data:image/svg+xml;base64,');
    expect(text).toContain('@import "/assets/more.css"');
    expect(notices.join(' ')).toContain('@import');
  });

  it('asks for a path without its query or fragment', async () => {
    const { fetchApp, asked } = app(FILES);
    await withAppFiles('<link rel="stylesheet" href="/assets/app.css?token=secret#x">', appCopier(TARGET, fetchApp));
    expect(asked[0]).toBe(`${TARGET}/assets/app.css`);
  });

  it('copies what an inline style and a style attribute name', async () => {
    const { fetchApp } = app(FILES);
    const copier = appCopier(TARGET, fetchApp);
    const html = await withAppFiles(
      '<style>@font-face{src:url(/fonts/f.woff2)}</style><div style="background:url(/img/bg.png)"></div>',
      copier,
    );
    expect(html).toMatch(/url\(\.\.\/app\/[0-9a-f]{16}\.woff2\)/);
    expect(html).toMatch(/url\(\.\.\/app\/[0-9a-f]{16}\.png\)/);
    expect(copier.result().files.size).toBe(2);
  });

  it('follows a stylesheet that an inline style imports, one level of stylesheet down', async () => {
    const { fetchApp } = app(FILES);
    const copier = appCopier(TARGET, fetchApp);
    const html = await withAppFiles('<style>@import "/assets/more.css";</style>', copier);
    expect(html).toMatch(/@import "\.\.\/app\/[0-9a-f]{16}\.css"/);
    expect(copier.result().files.size).toBe(1);
  });

  it('never copies an SVG as a file: not for an image or an icon a page can open by its address', async () => {
    const { fetchApp } = app(FILES);
    const copier = appCopier(TARGET, fetchApp);
    const source = '<link rel="icon" href="/icon.svg"><img src="/icon.svg">';
    const html = await withAppFiles(source, copier);
    expect(html).toBe(source);
    const { files, notices } = copier.result();
    expect(files.size).toBe(0);
    expect(notices.join(' ')).toContain('SVG');
  });

  it('leaves the addresses that aren’t the app’s as they were, and asks for nothing', async () => {
    const { fetchApp, asked } = app(FILES);
    const source =
      '<link rel="stylesheet" href="https://fonts.googleapis.com/css?family=X"><img src="data:image/png;base64,AAAA"><img src="rel.png"><img src="//cdn.example/a.png">';
    expect(await withAppFiles(source, appCopier(TARGET, fetchApp))).toBe(source);
    expect(asked).toEqual([]);
  });

  it('refuses a file that isn’t what the page asked for, as a dev server’s fallback page isn’t', async () => {
    const { fetchApp } = app({ '/gone.css': { type: 'text/html', body: '<!doctype html>' } });
    const copier = appCopier(TARGET, fetchApp);
    const source = '<link rel="stylesheet" href="/gone.css">';
    expect(await withAppFiles(source, copier)).toBe(source);
    expect(copier.result().notices[0]).toContain('/gone.css wasn’t copied');
  });

  it('copies a file once, however many times it is named', async () => {
    const { fetchApp, asked } = app(FILES);
    const copier = appCopier(TARGET, fetchApp);
    await withAppFiles('<img src="/logo.png"><img src="/logo.png"><img src="/logo.png?x=1">', copier);
    expect(asked).toEqual([`${TARGET}/logo.png`]);
    expect(copier.result().files.size).toBe(1);
  });

  it('stops at the number of files the board may carry', async () => {
    const many: Record<string, { type: string; body: string }> = {};
    for (let i = 0; i < APP_LIMITS.files + 5; i++) many[`/i${i}.png`] = { type: 'image/png', body: `P${i}` };
    const { fetchApp } = app(many);
    const copier = appCopier(TARGET, fetchApp);
    const tags = Object.keys(many)
      .map((p) => `<img src="${p}">`)
      .join('');
    await withAppFiles(tags, copier);
    const { files, notices } = copier.result();
    expect(files.size).toBe(APP_LIMITS.files);
    expect(notices.join(' ')).toContain('at most');
    expect(notices.length).toBeLessThanOrEqual(APP_LIMITS.notices + 2);
  });

  it('stops at the bytes the board may carry', async () => {
    const big = 'x'.repeat(APP_LIMITS.bytes / 2 + 1);
    const { fetchApp } = app({
      '/a.png': { type: 'image/png', body: big },
      '/b.png': { type: 'image/png', body: big },
    });
    const copier = appCopier(TARGET, fetchApp);
    await withAppFiles('<img src="/a.png"><img src="/b.png">', copier);
    expect(copier.result().files.size).toBe(1);
    expect(copier.result().notices.join(' ')).toContain('together');
  });

  it('leaves out an SVG too big to put in a stylesheet', async () => {
    const { fetchApp } = app({ '/big.svg': { type: 'image/svg+xml', body: 'x'.repeat(APP_LIMITS.svg + 1) } });
    const copier = appCopier(TARGET, fetchApp);
    const source = '<style>a{background:url(/big.svg)}</style>';
    expect(await withAppFiles(source, copier)).toBe(source);
  });
});

describe('when the app can’t be copied from', () => {
  const source = '<link rel="stylesheet" href="/assets/app.css"><img src="/logo.png">';

  it('says there is no app to copy from when there is no --target', async () => {
    const { fetchApp, asked } = app(FILES);
    const copier = appCopier(undefined, fetchApp);
    expect(await withAppFiles(source, copier)).toBe(source);
    expect(asked).toEqual([]);
    expect(copier.result().notices[0]).toContain('no --target');
    expect(copier.result().notices[0]).toContain('2 files');
  });

  it('copies nothing from a --target that is not on this machine', async () => {
    const { fetchApp, asked } = app(FILES);
    const copier = appCopier('https://app.example.com', fetchApp);
    expect(await withAppFiles(source, copier)).toBe(source);
    expect(asked).toEqual([]);
    expect(copier.result().notices[0]).toContain('isn’t a dev server on this machine');
  });

  it('says the app isn’t running when it doesn’t answer, and stops asking', async () => {
    const asked: string[] = [];
    const copier = appCopier(TARGET, async (url) => {
      asked.push(url);
      return { why: 'the app didn’t answer', down: true };
    });
    expect(await withAppFiles(source, copier)).toBe(source);
    const second = await withAppFiles('<img src="/more.png">', copier);
    expect(second).toBe('<img src="/more.png">');
    expect(asked.length).toBeLessThanOrEqual(2);
    expect(copier.result().notices[0]).toContain('isn’t running');
  });

  it('has nothing to say about a draft that links nothing of the app’s', async () => {
    const { fetchApp } = app(FILES);
    const copier = appCopier(undefined, fetchApp);
    const plain = '<p>hello</p>';
    expect(await withAppFiles(plain, copier)).toBe(plain);
    expect(copier.result().notices).toEqual([]);
  });
});
