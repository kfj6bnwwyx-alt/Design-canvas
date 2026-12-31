import { describe, expect, it, vi } from 'vitest';
import { NO_CLOCK_LIMIT } from '../../scripts/cpuTime.ts';
import { draftSource, type PageSources } from './draftSource.ts';

// CPU-bound with nothing to wait for: the clock's limit would only fail it on a busy machine (see NO_CLOCK_LIMIT).
vi.setConfig({ testTimeout: NO_CLOCK_LIMIT });

const PAGE = '<!doctype html><html><head></head><body><h1 class="t">Home</h1><p>x</p></body></html>';
const info = { id: 's', page: '/', width: 1280, takenAt: 1, scrollY: 0 };

const sources = (o: Partial<PageSources> = {}): PageSources => ({
  keepsSnapshots: true,
  lastSeen: async () => ({ info, html: PAGE }),
  readDraft: async () => PAGE,
  noApp: false,
  readPage: async () => ({ error: 'the app couldn’t be reached' }),
  ...o,
});

const swap = { from_page: '/', selector: 'h1.t', element_html: '<h1 class="t">New</h1>' };

describe('draftSource', () => {
  it('passes a whole page through as it is', async () => {
    expect(await draftSource({ html: '<p>x</p>' }, sources())).toEqual({ html: '<p>x</p>' });
  });

  it('swaps an element into the page as last seen, and says where it came from', async () => {
    const out = await draftSource(swap, sources());
    expect('html' in out && out.html).toContain('<h1 class="t">New</h1><p>x</p>');
    expect('from' in out && out.from).toContain('as last seen at 1280px wide');
  });

  it('asks for the width of the device it was given', async () => {
    const lastSeen = vi.fn(async (_page: string, _width: number) => ({ info, html: PAGE }));
    await draftSource({ ...swap, device: 'Mobile' }, sources({ lastSeen }));
    expect(lastSeen.mock.calls[0][0]).toBe('/');
    expect(lastSeen.mock.calls[0][1]).not.toBe(1280);
  });

  it("swaps into a draft's own file", async () => {
    const readDraft = vi.fn(async (_slug: string) => PAGE as string | null);
    const out = await draftSource({ ...swap, from_page: '/__canvas-draft/plan' }, sources({ readDraft }));
    expect(readDraft).toHaveBeenCalledWith('plan');
    expect('html' in out && out.html).toContain('New');
    const gone = await draftSource(
      { ...swap, from_page: '/__canvas-draft/gone' },
      sources({ readDraft: async () => null }),
    );
    expect(gone).toEqual({ error: "There's no draft at /__canvas-draft/gone." });
  });

  it('reads the page from the app where there is no saved copy, or none is kept', async () => {
    const readPage = vi.fn(async () => ({ html: PAGE }));
    for (const o of [{ lastSeen: async () => null }, { keepsSnapshots: false }]) {
      const out = await draftSource(swap, sources({ ...o, readPage }));
      expect('from' in out && out.from).toContain('as the app serves it');
      expect('html' in out && out.html).toContain('New');
    }
    const wrong = await draftSource({ ...swap, selector: 'h2.t' }, sources({ keepsSnapshots: false, readPage }));
    expect('error' in wrong && wrong.error).toContain('the HTML the app serves for /');
  });

  it('has an open screen of the page say how it looks now where there is no saved copy yet', async () => {
    let kept: { info: typeof info; html: string } | null = null;
    const fresh = vi.fn(async () => {
      kept = { info, html: PAGE };
      return true;
    });
    const readPage = vi.fn(async () => ({ html: '' }));
    const out = await draftSource(swap, sources({ lastSeen: async () => kept, fresh, readPage }));
    expect('from' in out && out.from).toContain('as last seen');
    expect(fresh).toHaveBeenCalledWith('/', 1280);
    expect(readPage).not.toHaveBeenCalled();
    // One that is there is used as it is.
    await draftSource(swap, sources({ fresh }));
    expect(fresh).toHaveBeenCalledTimes(1);
  });

  it('asks a sheet just put on the board until its page has come to rest', async () => {
    vi.useFakeTimers();
    try {
      let asked = 0;
      const fresh = vi.fn(async () => ++asked === 3);
      const lastSeen = async () => (asked < 3 ? null : { info, html: PAGE });
      const drawing = draftSource({ ...swap, from_page: '/.canvas-sheet/Button.html' }, sources({ lastSeen, fresh }));
      await vi.runAllTimersAsync();
      expect(await drawing).toMatchObject({ from: expect.stringContaining('as last seen') });
      expect(fresh).toHaveBeenCalledTimes(3);
      // Any other page can be read from the app, so it is asked once.
      fresh.mockClear();
      await draftSource(swap, sources({ lastSeen: async () => null, fresh: fresh.mockResolvedValue(false) }));
      expect(fresh).toHaveBeenCalledTimes(1);
    } finally {
      vi.useRealTimers();
    }
  });

  it('has a sheet’s open screen say how it looks now though there is a copy, which may be of other code', async () => {
    const sheet = { ...swap, from_page: '/.canvas-sheet/Button.html' };
    let html = PAGE.replace('<p>x</p>', '<p>old</p>');
    const fresh = vi.fn(async () => {
      html = PAGE;
      return true;
    });
    const out = await draftSource(sheet, sources({ lastSeen: async () => ({ info, html }), fresh }));
    expect('html' in out && out.html).toContain('<p>x</p>');
    // Where none is open, the copy there is has to do, and that is said.
    vi.useFakeTimers();
    const drawing = draftSource(sheet, sources({ fresh: async () => false }));
    await vi.runAllTimersAsync();
    vi.useRealTimers();
    expect(await drawing).toMatchObject({ from: expect.stringContaining('no open screen of it answered') });
  });

  it('has the fonts of the page that nothing on it uses yet, for what is swapped in', async () => {
    const faces = '@font-face { font-family: Inter; font-weight: 700; src: url("http://localhost:4401/b.woff2"); }';
    const lastSeen = async () => ({ info, html: PAGE, faces });
    const out = await draftSource({ ...swap, css: '.t { font-weight: 700 }' }, sources({ lastSeen }));
    expect('html' in out && out.html).toContain(`<style>${faces}</style><style>.t { font-weight: 700 }</style></head>`);
  });

  it('never makes an option from a sheet as it is served, which is empty until its script runs', async () => {
    const readPage = vi.fn(async () => ({ html: PAGE }));
    const sheet = { ...swap, from_page: '/.canvas-sheet/Button.html' };
    vi.useFakeTimers();
    const drawing = draftSource(sheet, sources({ lastSeen: async () => null, fresh: async () => false, readPage }));
    await vi.runAllTimersAsync();
    vi.useRealTimers();
    const out = await drawing;
    expect('error' in out && out.error).toContain('no saved copy');
    expect(readPage).not.toHaveBeenCalled();
  });

  it('says why when there is no app, or the page cannot be read', async () => {
    const none = await draftSource(swap, sources({ noApp: true }));
    expect('error' in none && none.error).toContain('no app (--no-app)');
    const unread = await draftSource(
      swap,
      sources({ lastSeen: async () => null, readPage: async () => ({ error: 'it answered 404' }) }),
    );
    expect('error' in unread && unread.error).toContain('it answered 404');
    expect('error' in unread && unread.error).toContain('whole page as html');
  });

  it('refuses a selector that fits nothing or many, with a reason to act on', async () => {
    const nothing = await draftSource({ ...swap, selector: 'h2.t' }, sources());
    expect('error' in nothing && nothing.error).toContain('matches nothing');
    const html = '<html><head></head><body><p>a</p><p>b</p></body></html>';
    const two = await draftSource(
      { ...swap, selector: 'body > p' },
      sources({ lastSeen: async () => ({ info, html }) }),
    );
    expect('error' in two && two.error).toContain('matches 2 elements');
  });

  it('refuses asking for both ways, neither, or half of one', async () => {
    for (const input of [{ html: 'x', ...swap }, {}, { from_page: '/' }, { from_page: '/', selector: 'h1' }]) {
      expect('error' in (await draftSource(input, sources()))).toBe(true);
    }
  });

  it('keeps the sizes in bounds', async () => {
    expect('error' in (await draftSource({ ...swap, element_html: 'x'.repeat(200_001) }, sources()))).toBe(true);
    expect('error' in (await draftSource({ ...swap, css: 'x'.repeat(100_001) }, sources()))).toBe(true);
    expect('error' in (await draftSource({ html: 'x'.repeat(900_001) }, sources()))).toBe(true);
    const html = PAGE + ' '.repeat(8 * 1024 * 1024);
    const huge = await draftSource(swap, sources({ lastSeen: async () => ({ info, html }) }));
    expect('error' in huge && huge.error).toContain('too large');
  });
});
