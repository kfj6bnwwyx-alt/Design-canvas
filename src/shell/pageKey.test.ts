// @vitest-environment happy-dom
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { NEEDS_PAGE_KEY, PAGE_KEY, PASS_HASH } from '../shared/pageKey.ts';

const WHY = 'Only looking, for now.';

/** A canvas: what it was asked, whether an agent works there, and the keys and passes it knows. */
function server() {
  const state = { working: false, keys: [] as string[], passes: [] as string[], asked: [] as string[], given: 0 };
  const said = (status: number, body: object, headers = {}) => new Response(JSON.stringify(body), { status, headers });
  const refused = () => said(403, { error: WHY }, { [NEEDS_PAGE_KEY]: '1' });
  const answer = async (url: string, init: RequestInit = {}) => {
    state.asked.push(url.replace('/__canvas/api/', ''));
    if (url.endsWith('/page-key')) {
      const { key, pass } = JSON.parse(String(init.body)) as { key?: string; pass?: string };
      if (key && state.keys.includes(key)) return said(200, { key });
      if (state.working && !(pass && state.passes.includes(pass))) return refused();
      state.keys.push(`key-${++state.given}`);
      return said(200, { key: `key-${state.given}` });
    }
    const key = (init.headers as Record<string, string>)[PAGE_KEY];
    return state.keys.includes(key) ? said(200, { by: key }) : refused();
  };
  vi.stubGlobal('fetch', vi.fn(answer));
  return state;
}

/** A page just opened, which has nothing in memory. */
const opened = async () => {
  vi.resetModules();
  return import('./pageKey.ts');
};
const body = { method: 'POST', headers: { 'content-type': 'application/json' }, body: '{}' };
const ASK = '/__canvas/api/claude/ask';
const by = async (res: Promise<Response>) => (await (await res).json()).by;

beforeEach(() => {
  localStorage.clear();
  history.replaceState(null, '', '/__canvas/');
});
afterEach(() => {
  vi.restoreAllMocks();
  vi.unstubAllGlobals();
});

describe('acting', () => {
  it('sends the page’s key, asked for once', async () => {
    const canvas = server();
    const { acting } = await opened();
    expect(await Promise.all([by(acting(ASK, body)), by(acting(ASK, body))])).toEqual(['key-1', 'key-1']);
    expect(canvas.asked.filter((a) => a === 'page-key')).toHaveLength(1);
  });

  it('is refused, and says the canvas’s reason, in a browser let in by nobody; and works again when that is over', async () => {
    const canvas = server();
    canvas.working = true;
    const { acting, actingAloud, isPageRefused } = await opened();
    expect((await acting(ASK, body)).status).toBe(403);
    expect(isPageRefused()).toBe(false);
    const res = await actingAloud(ASK, body);
    expect(res.status).toBe(403);
    expect(isPageRefused()).toBe(true);
    // The caller can still read why.
    expect(await res.json()).toEqual({ error: WHY });
    canvas.working = false;
    expect((await acting(ASK, body)).status).toBe(200);
    expect(isPageRefused()).toBe(false);
  });
});

describe('a browser that has a key', () => {
  it('acts from any page opened there while an agent works, however the one before went', async () => {
    const canvas = server();
    const first = await opened();
    await first.acting(ASK, body);
    canvas.working = true;
    // Closed, crashed or still open beside it: nothing is asked of the page before.
    for (let i = 0; i < 3; i++) expect(await by((await opened()).acting(ASK, body))).toBe('key-1');
  });

  it('drops one from an earlier start of the canvas, and has another before it is needed', async () => {
    const canvas = server();
    await (await opened()).acting(ASK, body);
    canvas.keys = [];
    void (await opened()).askForKey();
    await vi.waitFor(() => expect(canvas.keys).toEqual(['key-2']));
    canvas.working = true;
    expect(await by((await opened()).acting(ASK, body))).toBe('key-2');
  });

  it('is put right from tabs left open over a restart, by whichever acts first', async () => {
    const canvas = server();
    const [one, two] = [await opened(), await opened()];
    await one.acting(ASK, body);
    await two.acting(ASK, body);
    canvas.keys = [];
    expect(await by(one.acting(ASK, body))).toBe('key-2');
    canvas.working = true;
    expect(await by(two.acting(ASK, body))).toBe('key-2');
  });

  it('does not lose it by being refused for something else, or by an old page being refused', async () => {
    const canvas = server();
    const { acting } = await opened();
    await acting(ASK, body);
    vi.mocked(fetch).mockResolvedValueOnce(new Response('{}', { status: 403 }));
    expect((await acting(ASK, body)).status).toBe(403);
    canvas.working = true;
    expect(await by(acting(ASK, body))).toBe('key-1');
  });

  it('keeps it in memory where the browser keeps nothing', async () => {
    vi.spyOn(Storage.prototype, 'getItem').mockImplementation(() => {
      throw new Error('No storage');
    });
    vi.spyOn(Storage.prototype, 'setItem').mockImplementation(() => {
      throw new Error('No storage');
    });
    const canvas = server();
    const { acting } = await opened();
    await acting(ASK, body);
    canvas.working = true;
    expect(await by(acting(ASK, body))).toBe('key-1');
  });
});

it('is let in by the link from the terminal, which the address doesn’t keep and later pages need no more', async () => {
  const canvas = server();
  canvas.working = true;
  canvas.passes = ['printed'];
  history.replaceState(null, '', `/__canvas/?rest-after=1${PASS_HASH}printed`);
  const { acting } = await opened();
  expect((await acting(ASK, body)).status).toBe(200);
  expect(location.hash).toBe('');
  expect(location.search).toBe('?rest-after=1');
  canvas.passes = [];
  expect((await (await opened()).acting(ASK, body)).status).toBe(200);
});

it('leaves what is under another port alone, and names its own', async () => {
  server();
  localStorage.setItem('canvas:page-key:9999', 'another');
  await (await opened()).acting(ASK, body);
  expect(localStorage.getItem('canvas:page-key:9999')).toBe('another');
  expect(localStorage.getItem(`canvas:page-key:${location.port}`)).toBe('key-1');
});
