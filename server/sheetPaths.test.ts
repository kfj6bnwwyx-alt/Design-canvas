import http from 'node:http';
import type { AddressInfo } from 'node:net';
import { afterAll, beforeAll, beforeEach, describe, expect, it } from 'vitest';
import { MAX_CSS_READ } from './publish/cssRefs.ts';
import { MOST_DEEP, MOST_SHEETS, sheetPaths } from './sheetPaths.ts';

type Answer = { css?: string; status?: number; type?: string; to?: string; silent?: boolean };

let site: http.Server;
let other: http.Server;
let origin: string;
let elsewhere: string;
let answers: Record<string, Answer>;
let seen: { url: string; headers: http.IncomingHttpHeaders }[];
let strangers: string[];

const listen = async (server: http.Server) => {
  await new Promise<void>((resolve) => server.listen(0, '127.0.0.1', resolve));
  return `http://127.0.0.1:${(server.address() as AddressInfo).port}`;
};

beforeAll(async () => {
  site = http.createServer((req, res) => {
    seen.push({ url: req.url ?? '', headers: req.headers });
    const a = answers[req.url ?? ''] ?? { status: 404 };
    if (a.silent) return;
    if (a.to) return void res.writeHead(302, { location: a.to }).end();
    res.writeHead(a.status ?? 200, { 'content-type': a.type ?? 'text/css; charset=utf-8' }).end(a.css ?? '');
  });
  other = http.createServer((req, res) => {
    strangers.push(req.url ?? '');
    res.writeHead(200, { 'content-type': 'text/css' }).end();
  });
  origin = await listen(site);
  elsewhere = await listen(other);
});
afterAll(() => {
  site.closeAllConnections();
  site.close();
  other.close();
});
beforeEach(() => {
  answers = {};
  seen = [];
  strangers = [];
});

const from = (paths: string[], options = {}) => read(paths, options).then((r) => [...new Set(r.paths)].sort());

const read = (paths: string[], options = {}) =>
  sheetPaths(
    new URL('/page', origin),
    paths.map((p) => new URL(p, origin)),
    options,
  );

const fetched = () => seen.map((s) => s.url).sort();

describe('what a site’s stylesheets name', () => {
  it('is their fonts, pictures and imports, from where each sheet is, without queries', async () => {
    answers['/css/a.css'] = {
      css: `@import "b.css?v=1"; @font-face { src: url(../fonts/f.woff2?x) }
        p { background: url("/bg.png#top"), url(data:image/png,x), url(${elsewhere}/no.png) }`,
    };
    answers['/css/b.css'] = { css: 'p { background: url(deep.png) }' };
    expect(await from(['/css/a.css?v=2'], { headers: { 'x-bypass': 'let-me-in' } })).toEqual([
      '/bg.png',
      '/css/b.css',
      '/css/deep.png',
      '/fonts/f.woff2',
    ]);
    expect(fetched()).toEqual(['/css/a.css', '/css/b.css']);
    for (const { headers } of seen) {
      expect(headers['x-bypass']).toBe('let-me-in');
      expect(headers.cookie).toBeUndefined();
    }
  });

  it('is read after a redirect on the site, which the draft will follow too', async () => {
    answers['/a.css'] = { to: '/v2/a.css?sig=1' };
    answers['/v2/a.css'] = { css: 'p { background: url(x.png) }' };
    expect(await from(['/a.css'])).toEqual(['/v2/a.css', '/v2/x.png']);
    expect(fetched()).toEqual(['/a.css', '/v2/a.css']);
  });

  it('asks nothing of another origin, by import or by redirect', async () => {
    answers['/a.css'] = { css: `@import url(${elsewhere}/i.css);` };
    answers['/b.css'] = { to: `${elsewhere}/r.css` };
    await from(['/a.css', '/b.css', `${elsewhere}/linked.css`]);
    expect(strangers).toEqual([]);
  });

  it('is nothing of an answer that isn’t a stylesheet, or is too long', async () => {
    const css = 'p { background: url(/x.png) }';
    answers['/missing.css'] = { css, status: 404 };
    answers['/page.css'] = { css, type: 'text/html' };
    answers['/long.css'] = { css: css + ' '.repeat(MAX_CSS_READ) };
    expect(await from(['/missing.css', '/page.css', '/long.css'])).toEqual([]);
  });

  it('ends a circle of imports, fetching each sheet once', async () => {
    answers['/a.css'] = { css: '@import "b.css";' };
    answers['/b.css'] = { css: '@import "a.css?again";' };
    await from(['/a.css', '/a.css?v=2']);
    expect(fetched()).toEqual(['/a.css', '/b.css']);
  });

  it(`follows imports ${MOST_DEEP} deep`, async () => {
    for (let i = 0; i < 6; i++) answers[`/${i}.css`] = { css: `@import "${i + 1}.css";` };
    const found = await from(['/0.css']);
    expect(fetched()).toEqual(['/0.css', '/1.css', '/2.css', '/3.css']);
    // The next is named, so the draft may load it; it isn't read.
    expect(found).toContain('/4.css');
    expect(found).not.toContain('/5.css');
  });

  it(`reads ${MOST_SHEETS} sheets and no more`, async () => {
    const paths = Array.from({ length: MOST_SHEETS + 1 }, (_, i) => `/${i}.css`);
    await from(paths);
    expect(seen).toHaveLength(MOST_SHEETS);
  });

  it('gives up on a site that doesn’t answer, keeping what it has', async () => {
    answers['/a.css'] = { css: '@import "slow.css"; p { background: url(x.png) }' };
    answers['/slow.css'] = { silent: true };
    expect(await from(['/a.css'], { patience: 200 })).toEqual(['/slow.css', '/x.png']);
  });

  it('says nothing where no limit cut the read short', async () => {
    answers['/a.css'] = { css: '@import "b.css";' };
    answers['/b.css'] = { css: '@import "a.css";' };
    answers['/page.css'] = { type: 'text/html' };
    expect((await read(['/a.css', '/page.css', '/missing.css', `${elsewhere}/x.css`])).note).toBeUndefined();
  });

  it(`says when there were more than ${MOST_SHEETS} sheets`, async () => {
    const paths = Array.from({ length: MOST_SHEETS + 1 }, (_, i) => `/${i}.css`);
    expect((await read(paths)).note).toBe(cut(`only the first ${MOST_SHEETS} were read`));
  });

  it(`says when imports went more than ${MOST_DEEP} deep`, async () => {
    for (let i = 0; i < 6; i++) answers[`/${i}.css`] = { css: `@import "${i + 1}.css";` };
    expect((await read(['/0.css'])).note).toBe(cut(`imports more than ${MOST_DEEP} deep weren’t read`));
  });

  it('says when a sheet was too long to read', async () => {
    answers['/long.css'] = { css: ' '.repeat(MAX_CSS_READ + 1) };
    expect((await read(['/long.css'])).note).toBe(cut('one over 1 MB wasn’t read'));
  });

  it('says when time ran out', async () => {
    answers['/slow.css'] = { silent: true };
    expect((await read(['/slow.css'], { patience: 200 })).note).toBe(cut('some didn’t answer in time'));
  });

  it('says every limit that was met', async () => {
    answers['/long.css'] = { css: ' '.repeat(MAX_CSS_READ + 1) };
    answers['/slow.css'] = { silent: true };
    expect((await read(['/long.css', '/slow.css'], { patience: 500 })).note).toBe(
      cut('one over 1 MB wasn’t read; some didn’t answer in time'),
    );
  });
});

const cut = (why: string) =>
  `Not all of the page’s stylesheets were read (${why}), so some fonts or backgrounds may be missing from the draft.`;
