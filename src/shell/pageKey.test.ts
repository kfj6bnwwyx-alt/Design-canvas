// @vitest-environment happy-dom
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { NEEDS_PAGE_KEY, PAGE_KEY, PASS_HASH } from '../shared/pageKey.ts';

const KEPT = 'canvas:page-pass';

/** A canvas: what it was asked, whether an agent works there, and the keys and passes it knows. */
function server() {
  const state = { working: false, keys: ['none'], passes: [] as string[], asked: [] as string[], given: 0 };
  const said = (status: number, body: object, headers = {}) => new Response(JSON.stringify(body), { status, headers });
  const answer = async (url: string, init: RequestInit = {}) => {
    state.asked.push(url.replace('/__canvas/api/', ''));
    if (url.endsWith('/leaving')) return said(200, {});
    if (url.endsWith('/page-key')) {
      const { pass } = JSON.parse(String(init.body)) as { pass?: string };
      if (state.working && !(pass && state.passes.includes(pass))) return said(403, {});
      const n = ++state.given;
      state.keys.push(`key-${n}`);
      return said(200, { key: `key-${n}`, pass: `pass-${n}` });
    }
    const key = (init.headers as Record<string, string>)[PAGE_KEY];
    return state.keys.includes(key) ? said(200, { by: key }) : said(403, {}, { [NEEDS_PAGE_KEY]: '1' });
  };
  vi.stubGlobal('fetch', vi.fn(answer));
  return state;
}

/** A page just opened, which has nothing in memory. */
const opened = async () => {
  vi.resetModules();
  return import('./pageKey.ts');
};
const stop = { method: 'POST', headers: { 'content-type': 'application/json' }, body: '{}' };
const STOP = '/__canvas/api/claude/stop';

beforeEach(() => {
  sessionStorage.clear();
  history.replaceState(null, '', '/__canvas/');
});
afterEach(() => {
  vi.unstubAllGlobals();
});

describe('acting', () => {
  it('sends the page’s key, asked for once', async () => {
    const canvas = server();
    const { acting } = await opened();
    const answers = await Promise.all([acting(STOP, stop), acting(STOP, stop)]);
    expect(await Promise.all(answers.map((r) => r.json()))).toEqual([{ by: 'key-1' }, { by: 'key-1' }]);
    expect(canvas.asked.filter((a) => a === 'page-key')).toHaveLength(1);
  });

  it('gets another when the canvas was started again since', async () => {
    const canvas = server();
    const { acting } = await opened();
    await acting(STOP, stop);
    canvas.keys = [];
    expect(await (await acting(STOP, stop)).json()).toEqual({ by: 'key-2' });
  });

  it('is refused, and says so, in a page opened while an agent works; and works again when that is over', async () => {
    const canvas = server();
    canvas.working = true;
    const { acting, actingAloud, isPageRefused } = await opened();
    expect((await acting(STOP, stop)).status).toBe(403);
    expect(isPageRefused()).toBe(false);
    expect((await actingAloud(STOP, stop)).status).toBe(403);
    expect(isPageRefused()).toBe(true);
    canvas.working = false;
    expect((await acting(STOP, stop)).status).toBe(200);
    expect(isPageRefused()).toBe(false);
  });
});

describe('a page loaded again while an agent works', () => {
  it('goes on acting, by a pass left for it, which is not the key and is taken as it opens', async () => {
    const canvas = server();
    const first = await opened();
    first.startPageKey();
    await first.acting(STOP, stop);
    expect(sessionStorage.length).toBe(0);
    window.dispatchEvent(new Event('pagehide'));
    expect(sessionStorage.getItem(KEPT)).toBe('pass-1');
    expect(canvas.asked.at(-1)).toBe('page-key/leaving');

    canvas.working = true;
    canvas.passes = ['pass-1'];
    const second = await opened();
    expect(await (await second.acting(STOP, stop)).json()).toEqual({ by: 'key-2' });
    expect(sessionStorage.length).toBe(0);
  });

  it('is let in by the link from the terminal, which the address doesn’t keep', async () => {
    const canvas = server();
    canvas.working = true;
    canvas.passes = ['printed'];
    history.replaceState(null, '', `/__canvas/?rest-after=1${PASS_HASH}printed`);
    const { acting } = await opened();
    expect((await acting(STOP, stop)).status).toBe(200);
    expect(location.hash).toBe('');
    expect(location.search).toBe('?rest-after=1');
  });
});

it('has the key of another tab of the same browser', async () => {
  const canvas = server();
  const first = await opened();
  first.startPageKey();
  await first.acting(STOP, stop);
  canvas.working = true;
  const second = await opened();
  expect(await (await second.acting(STOP, stop)).json()).toEqual({ by: 'key-1' });
});
