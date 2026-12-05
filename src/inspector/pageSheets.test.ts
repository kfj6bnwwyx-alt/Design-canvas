// @vitest-environment happy-dom
import { describe, expect, it, vi } from 'vitest';
import { rememberedSheets, remoteSheets, wholeUrl, wholeUrlsInCss } from './pageSheets.ts';

const base = 'http://localhost:5173/assets/site.css';

it('makes the addresses in CSS whole against its stylesheet', () => {
  expect(wholeUrlsInCss('a{background:url(img/a.png)} b{src:url("/f.woff2")}', base)).toBe(
    'a{background:url("http://localhost:5173/assets/img/a.png")} b{src:url("http://localhost:5173/f.woff2")}',
  );
});

it('leaves data, fragments and whole addresses as they are', () => {
  const css =
    'a{background:url(data:image/png;base64,AA)} b{filter:url(#f)} c{background:url(https://cdn.example/x.png)}';
  expect(wholeUrlsInCss(css, base)).toBe(css);
  expect(wholeUrl('#f', base)).toBe('#f');
});

it('writes an address with a quote in it encoded, so it stays one string', () => {
  expect(wholeUrlsInCss('a{background:url(x\\".png)}', base)).not.toMatch(/url\("[^"]*"[^)]/);
});

describe('remoteSheets', () => {
  const link = (href: string) => {
    const el = document.createElement('link');
    el.rel = 'stylesheet';
    el.href = href;
    document.head.append(el);
    return el;
  };
  const always = () => true;

  it("reads another site's stylesheet that allows it, with its addresses made whole against it", async () => {
    document.head.innerHTML = '';
    const bootstrap = link('https://cdn.jsdelivr.net/npm/bootstrap/dist/css/bootstrap.min.css');
    const fonts = link('https://fonts.googleapis.com/css2?family=Inter');
    const read = vi.fn(async (url: string) =>
      url.includes('fonts') ? '@font-face{src:url(/s/inter.woff2)}' : '.btn{background:url(img/x.png)}</style>',
    );
    const sheets = await remoteSheets(document, { read, unreadable: always });
    expect(sheets.get(bootstrap)).toBe(
      '.btn{background:url("https://cdn.jsdelivr.net/npm/bootstrap/dist/css/img/x.png")}<\\/style>',
    );
    expect(sheets.get(fonts)).toBe('@font-face{src:url("https://fonts.googleapis.com/s/inter.woff2")}');
  });

  it('keeps within its limits: each sheet, all of them, and fetches each address once a page', async () => {
    document.head.innerHTML = '';
    const big = link('https://cdn.example.com/big.css');
    const a = link('https://cdn.example.com/a.css');
    const b = link('https://cdn.example.com/b.css');
    const sizes: Record<string, number> = { big: 300, a: 60, b: 60 };
    const read = vi.fn(async (url: string) => 'x'.repeat(sizes[url.split('/').pop()?.split('.')[0] ?? ''] ?? 0));
    const o = { read: rememberedSheets(read), unreadable: always, each: 100, total: 100 };
    const sheets = await remoteSheets(document, o);
    expect(sheets.has(big)).toBe(false);
    expect(sheets.has(a)).toBe(true);
    expect(sheets.has(b)).toBe(false);
    await remoteSheets(document, o);
    expect(read).toHaveBeenCalledTimes(3);
  });

  it('leaves alone a sheet it can read already, or one it fails to fetch', async () => {
    document.head.innerHTML = '';
    const own = link('http://localhost:3000/own.css');
    const blocked = link('https://cdn.example.com/no-cors.css');
    const read = vi.fn(async (_url: string) => null);
    const sheets = await remoteSheets(document, { read, unreadable: (el) => el !== own });
    expect(sheets.size).toBe(0);
    expect(read).toHaveBeenCalledTimes(1);
    expect(read.mock.calls[0][0]).toBe(blocked.href);
  });
});
