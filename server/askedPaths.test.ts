import { EventEmitter } from 'node:events';
import { describe, expect, it } from 'vitest';
import { AskedPaths, MOST_PATHS, passToSite } from './askedPaths.ts';

type Headers = Record<string, string | undefined>;
const headers = (site?: string, dest?: string, mode = 'no-cors', more: Headers = {}): Headers => ({
  'sec-fetch-site': site,
  'sec-fetch-dest': dest,
  'sec-fetch-mode': mode,
  ...more,
});

/** One request through the gate, answered with `status` if it's let by. */
function ask(asked: AskedPaths, url: string, h: Headers, method = 'GET', status = 200) {
  const req = { method, url, headers: h };
  const res = Object.assign(new EventEmitter(), { statusCode: status });
  const passed = passToSite(req, res, asked);
  if (passed) res.emit('finish');
  return { passed, url: req.url, headers: req.headers };
}

const own = (dest: string) => headers('same-origin', dest);
const draft = (dest = 'image', more: Headers = {}) => headers('same-site', dest, 'no-cors', more);

/** A set holding what a page of the site has loaded. */
function loadedBy(url: string, dest = 'style') {
  const asked = new AskedPaths();
  ask(asked, url, own(dest));
  return asked;
}

describe('what a page of the site asked for', () => {
  it.each(['style', 'image', 'font'])('is what another origin may have: a %s', (dest) => {
    expect(ask(loadedBy('/a', dest), '/a', draft(dest)).passed).toBe(true);
  });

  it('is nothing else: another origin gets no other path', () => {
    const asked = loadedBy('/app.css');
    for (const url of ['/leak-abc', '/app.css/x', '/App.css', '/%61pp.css', '/app.css/..%2fleak'])
      expect(ask(asked, url, draft()).passed).toBe(false);
  });

  it('goes without its query or the address of what asked, and the page’s own request goes as it came', () => {
    const asked = loadedBy('/app.css?v=2');
    const sent = ask(asked, '/app.css?said=secret', draft('style', { referer: 'http://localhost:4402/secret' }));
    expect(sent).toMatchObject({ passed: true, url: '/app.css' });
    expect(sent.headers.referer).toBeUndefined();
    const mine = ask(asked, '/app.css?v=2', { ...own('style'), referer: 'http://localhost:4401/' });
    expect(mine).toMatchObject({ url: '/app.css?v=2', headers: { referer: 'http://localhost:4401/' } });
  });

  it('is not added to by another origin, whatever it asks', () => {
    const asked = loadedBy('/app.css');
    ask(asked, '/leak', draft());
    ask(asked, '/leak', headers(undefined, undefined));
    ask(asked, '/leak', headers('same-site', 'iframe', 'navigate'));
    expect(ask(asked, '/leak', draft()).passed).toBe(false);
  });

  it.each([
    ['a script', own('script'), 'GET', 200],
    ['data the page fetched', headers('same-origin', 'empty', 'cors'), 'GET', 200],
    ['a page', headers('same-origin', 'document', 'navigate'), 'GET', 200],
    ['a POST', own('image'), 'POST', 200],
    ['one the site refused', own('image'), 'GET', 404],
    ['one the site failed on', own('image'), 'GET', 502],
  ] as const)('does not include %s', (_what, h, method, status) => {
    const asked = new AskedPaths();
    ask(asked, '/x', h, method, status);
    expect(ask(asked, '/x', draft()).passed).toBe(false);
  });

  it('counts one the browser already had', () => {
    const asked = new AskedPaths();
    ask(asked, '/x', own('image'), 'GET', 304);
    expect(ask(asked, '/x', draft()).passed).toBe(true);
  });

  it('lets another origin only read', () => {
    for (const method of ['POST', 'DELETE', 'HEAD'])
      expect(ask(loadedBy('/a'), '/a', draft(), method).passed).toBe(false);
  });

  it(`holds ${MOST_PATHS} paths, the longest unasked going first`, () => {
    const asked = new AskedPaths();
    for (let i = 0; i < MOST_PATHS; i++) asked.add(`/${i}`);
    asked.add('/0');
    asked.add('/new');
    expect(asked.has('/0')).toBe(true);
    expect(asked.has('/1')).toBe(false);
    asked.add(`/${'x'.repeat(3000)}`);
    expect(asked.has(`/${'x'.repeat(3000)}`)).toBe(false);
  });
});

describe('pages', () => {
  it.each(['iframe', 'document', 'frame'])('are opened as before: a %s', (dest) => {
    const asked = new AskedPaths();
    for (const site of ['same-site', 'same-origin', 'none'])
      expect(ask(asked, '/orders?id=1', headers(site, dest, 'navigate'))).toMatchObject({
        passed: true,
        url: '/orders?id=1',
      });
  });

  it('are not told what page of another origin sent the screen there', () => {
    const h = { ...headers('same-site', 'iframe', 'navigate'), referer: 'http://localhost:4402/secret' };
    expect(ask(new AskedPaths(), '/', h).headers.referer).toBeUndefined();
  });

  it('are not what an object or a prefetch is taken for', () => {
    for (const h of [headers('same-site', 'object', 'navigate'), headers('same-site', 'document', 'no-cors')])
      expect(ask(new AskedPaths(), '/x', h).passed).toBe(false);
  });

  it('are refused to a caller that says nothing of itself, unless asked before', () => {
    const asked = loadedBy('/a');
    expect(ask(asked, '/leak', {}).passed).toBe(false);
    expect(ask(asked, '/a?q', {})).toMatchObject({ passed: true, url: '/a' });
  });
});
