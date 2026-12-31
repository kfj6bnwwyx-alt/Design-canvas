// @vitest-environment happy-dom
import { act } from 'react';
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import type { FrameModel } from '../model/board.ts';
import { ctx, el, same } from '../model/editFixtures.ts';
import { recordChange, type TrackedEdit } from '../model/edits.ts';
import type { Pages } from '../model/reloadForCheck.ts';
import { recordToken } from '../model/tokenEdits.ts';
import { NO_SCREEN_TO_CHECK } from '../model/tokenVerify.ts';
import type { Edit, EditStatus } from '../shared/edit.ts';
import type { LiveToken } from '../shared/tokens.ts';
import type { Inspectors } from './bridge.ts';
import { renderHook } from './testRender.ts';
import { useVerification } from './useVerification.ts';

const frame = { id: 'f1', path: '/', device: 'Laptop', x: 0, y: 0 } as FrameModel;
const FRAMES = [frame];
const CONNECTED = { f1: true };
const WANT = '20px';

const tracked = (to = WANT): TrackedEdit =>
  recordChange([], el('a'), 'font-size', same('16px', to), same('16px', to), ctx(), null, 'f1')[0];

const sentAs = (t: TrackedEdit, status: EditStatus): Record<string, Edit> => ({ [t.edit.id]: { ...t.edit, status } });

interface Measure {
  type: 'measure';
  requestId: string;
}

function setup(
  edit: TrackedEdit,
  firstStatus: EditStatus = 'applied',
  showing: string | null = WANT,
  pages?: Pages,
  deployed = false,
) {
  let edits = [edit];
  let sent = sentAs(edit, firstStatus);
  /** What the page answers: its font size, or nothing found. */
  let shows = showing;
  const asked: string[] = [];
  const setStatus = vi.fn(async () => {});
  const clearPreview = vi.fn();
  const restorePreview = vi.fn();
  const inspectors = {
    send: (_frameId: string, msg: Measure) => {
      asked.push(msg.requestId);
      const styles = { 'font-size': shows ?? '' };
      queueMicrotask(() =>
        hook.result.current.answered({
          type: 'measured',
          requestId: msg.requestId,
          found: shows !== null,
          styles,
        } as never),
      );
    },
  } as unknown as Inspectors;
  const hook = renderHook(() =>
    useVerification({
      edits,
      sent,
      frames: FRAMES,
      connected: CONNECTED,
      inspectors,
      declares: () => true,
      learned: 0,
      setStatus,
      clearPreview,
      restorePreview,
      readTokens: async () => null,
      pages,
      deployed,
    }),
  );
  return {
    asked,
    setStatus,
    clearPreview,
    restorePreview,
    /** The server says where the edit it was sent stands. */
    status(status: EditStatus, as = edits[0]) {
      sent = sentAs(as, status);
      hook.rerender();
    },
    /** The edit changes here, which leaves it different from what Claude got. */
    changeEdit(next: TrackedEdit) {
      edits = [next];
      hook.rerender();
    },
    pageShows(value: string | null) {
      shows = value;
    },
  };
}

/** Let whatever's waiting on replies and timers go on, for this long. */
const run = (ms = 0) => act(() => vi.advanceTimersByTimeAsync(ms));

beforeEach(() => {
  vi.useFakeTimers();
});

afterEach(() => {
  vi.useRealTimers();
});

describe('useVerification of a deployed site', () => {
  let loads = 1;
  const site: Pages = { loads: () => loads, inUse: () => false, reload: vi.fn() };
  beforeEach(() => {
    loads = 1;
  });

  it('leaves an edit the site doesn’t show applied, with its preview back, and reloads nothing', async () => {
    const h = setup(tracked(), 'applied', '16px', site, true);
    await run(15_000);
    expect(h.setStatus).not.toHaveBeenCalled();
    expect(h.restorePreview).toHaveBeenCalledOnce();
    expect(site.reload).not.toHaveBeenCalled();
  });

  it('verifies a change to a component saying that the others weren’t compared', async () => {
    const t = tracked();
    const componentReach = { name: 'B', file: 'src/B.tsx', line: 3, reach: 'one' as const };
    const h = setup({ ...t, edit: { ...t.edit, componentReach } } as TrackedEdit, 'applied', WANT, site, true);
    await run(5000);
    const note = 'The others weren’t compared: this is a deployed site';
    expect(h.setStatus).toHaveBeenCalledWith(t.edit.id, 'verified', note);
  });

  it('looks again only once the page has loaded again, and verifies when it shows the change', async () => {
    const h = setup(tracked(), 'applied', '16px', site, true);
    await run(5000);
    const looked = h.asked.length;
    h.status('applied');
    await run(5000);
    expect(h.asked).toHaveLength(looked);

    loads = 2;
    h.pageShows(WANT);
    h.status('applied');
    await run(500);
    expect(h.setStatus).toHaveBeenCalledExactlyOnceWith(expect.any(String), 'verified', undefined);
  });
});

describe('useVerification', () => {
  it('reports verified once the page shows what was asked for, with its preview gone', async () => {
    const h = setup(tracked());
    await run();
    expect(h.clearPreview).toHaveBeenCalledOnce();
    expect(h.setStatus).toHaveBeenCalledExactlyOnceWith(expect.any(String), 'verified', undefined);
    expect(h.restorePreview).not.toHaveBeenCalled();
  });

  it('checks again when Claude applies an edit after a resend', async () => {
    const h = setup(tracked());
    await run();
    expect(h.setStatus).toHaveBeenCalledTimes(1);
    const firstChecks = h.asked.length;

    // A verified edit is sent again, and Claude says it applied it again.
    h.status('pending');
    await run();
    h.pageShows('18px');
    h.status('applied');
    await run();

    expect(h.asked.length).toBeGreaterThan(firstChecks);
    await run(11_000);
    expect(h.setStatus).toHaveBeenLastCalledWith(expect.any(String), 'failed', expect.stringContaining('18px'));
  });

  it('checks again after a check that stopped because the edit moved on', async () => {
    const h = setup(tracked(), 'applied', '18px');
    await run();
    expect(h.setStatus).not.toHaveBeenCalled();

    h.status('pending');
    await run(500);
    expect(h.restorePreview).toHaveBeenCalledOnce();
    expect(h.setStatus).not.toHaveBeenCalled();

    h.pageShows(WANT);
    h.status('applied');
    await run();
    expect(h.setStatus).toHaveBeenCalledExactlyOnceWith(expect.any(String), 'verified', undefined);
  });

  it('keeps measuring while the app reloads, then gives up and shows the preview again', async () => {
    const h = setup(tracked(), 'applied', null);
    await run(500);
    expect(h.setStatus).not.toHaveBeenCalled();
    const early = h.asked.length;
    await run(11_000);
    expect(h.asked.length).toBeGreaterThan(early);
    expect(h.setStatus).toHaveBeenCalledExactlyOnceWith(
      expect.any(String),
      'failed',
      expect.stringMatching(/^element not found on \/ \(.*dialog or menu.*resend\)$/),
    );
    expect(h.restorePreview).toHaveBeenCalledOnce();
  });

  it("doesn't start on an edit changed since it was sent", async () => {
    const edit = tracked();
    const h = setup(edit, 'pending');
    h.changeEdit(tracked('24px'));
    h.status('applied', edit);
    await run();
    expect(h.asked).toEqual([]);
    expect(h.setStatus).not.toHaveBeenCalled();
  });
});

describe('a page that never loaded again', () => {
  /** A page that takes a reload to show the change: it loads (and says hello) when sent `reload`, and then shows `after`. */
  function staticPage(after: string, using = false) {
    let loads = 1;
    const reload = vi.fn();
    const h = setup(tracked(), 'applied', '16px', {
      loads: () => loads,
      inUse: () => using,
      reload: (id) => {
        reload(id);
        queueMicrotask(() => {
          loads += 1;
          h.pageShows(after);
        });
      },
    });
    return { h, reload };
  }

  it('is reloaded once the window is out, and verifies when the reloaded page shows the change', async () => {
    const { h, reload } = staticPage(WANT);
    await run(9_000);
    expect(reload).not.toHaveBeenCalled();
    await run(2_500);
    expect(reload).toHaveBeenCalledExactlyOnceWith('f1');
    expect(h.setStatus).toHaveBeenCalledExactlyOnceWith(expect.any(String), 'verified', undefined);
  });

  it('fails saying the reloaded page still shows the old value', async () => {
    const { h, reload } = staticPage('16px');
    await run(20_000);
    expect(reload).toHaveBeenCalledOnce();
    expect(h.setStatus).toHaveBeenCalledExactlyOnceWith(
      expect.any(String),
      'failed',
      'font-size: wanted 20px, got 16px (the page was reloaded after the apply and still shows this)',
    );
    expect(h.restorePreview).toHaveBeenCalledOnce();
  });

  it('is not reloaded while someone uses it, and the failure says the page did not reload', async () => {
    const { h, reload } = staticPage(WANT, true);
    await run(20_000);
    expect(reload).not.toHaveBeenCalled();
    expect(h.setStatus).toHaveBeenCalledExactlyOnceWith(
      expect.any(String),
      'failed',
      expect.stringMatching(
        /got 16px \(the page hasn't reloaded since the apply, and wasn't reloaded .*someone is using it/,
      ),
    );
  });

  it('verifies as fast as ever when the page shows the change with no reload', async () => {
    const reload = vi.fn();
    const h = setup(tracked(), 'applied', WANT, { loads: () => 1, inUse: () => false, reload });
    await run();
    expect(h.setStatus).toHaveBeenCalledExactlyOnceWith(expect.any(String), 'verified', undefined);
    expect(reload).not.toHaveBeenCalled();
  });

  it('is not reloaded when it loaded by itself since the apply, as HMR does, and fails as before', async () => {
    let loads = 1;
    const reload = vi.fn();
    const h = setup(tracked(), 'applied', '16px', { loads: () => loads, inUse: () => false, reload });
    await run(5_000);
    loads = 2;
    await run(7_000);
    expect(reload).not.toHaveBeenCalled();
    expect(h.setStatus).toHaveBeenCalledExactlyOnceWith(
      expect.any(String),
      'failed',
      'font-size: wanted 20px, got 16px',
    );
  });
});

describe('useVerification of a token the project is getting', () => {
  const VALUE = 'oklch(0.72 0.11 75)';
  const added = () => recordToken([], { name: '--clay', from: '', to: VALUE, added: true }, ctx())[0];
  const declared = (value: string) => [{ file: 'src/app.css', value }];

  function setup(o: {
    page?: () => LiveToken[];
    files?: { file: string; value: string }[] | null;
    frames?: FrameModel[];
    connected?: Record<string, boolean>;
    deployed?: boolean;
    pages?: Pages;
  }) {
    const edit = added();
    const edits = [edit];
    const sent = sentAs(edit, 'applied');
    const setStatus = vi.fn(async () => {});
    const restorePreview = vi.fn();
    const stylesheets = vi.fn(async (_name: string) => (o.files === undefined ? [] : o.files));
    const hook = renderHook(() =>
      useVerification({
        edits,
        sent,
        frames: o.frames ?? FRAMES,
        connected: o.connected ?? CONNECTED,
        inspectors: {} as Inspectors,
        declares: () => false,
        // What makes the hook look again here, as a screen loading does in the board.
        learned: o.pages?.loads('f1') ?? 0,
        setStatus,
        clearPreview: vi.fn(),
        restorePreview,
        readTokens: async () => o.page?.() ?? [],
        stylesheets,
        deployed: o.deployed,
        pages: o.pages,
      }),
    );
    return {
      rerender: hook.rerender,
      setStatus,
      restorePreview,
      stylesheets,
      reason: () => hook.result.current.heldReason(edit.edit.id),
    };
  }
  const id = expect.any(String);

  it('is verified as soon as a page declares it right', async () => {
    const h = setup({ page: () => [{ name: '--clay', value: VALUE }] });
    await run(500);
    expect(h.setStatus).toHaveBeenCalledExactlyOnceWith(id, 'verified', undefined);
    expect(h.stylesheets).not.toHaveBeenCalled();
  });

  it('gives the pages ten seconds before the stylesheets decide', async () => {
    const h = setup({ files: declared(VALUE) });
    await run(9000);
    expect(h.stylesheets).not.toHaveBeenCalled();
    expect(h.setStatus).not.toHaveBeenCalled();
    await run(2000);
    expect(h.stylesheets).toHaveBeenCalledExactlyOnceWith('--clay');
    expect(h.setStatus).toHaveBeenCalledExactlyOnceWith(id, 'verified', 'Added. No open page uses it yet.');
    // Nothing the pages have says the token yet: the preview is what a field given it goes by.
    expect(h.restorePreview).toHaveBeenCalledOnce();
  });

  it('stays applied, saying why, where no stylesheet the canvas reads has it, and shows the preview', async () => {
    const h = setup({});
    await run(11_000);
    expect(h.setStatus).not.toHaveBeenCalled();
    expect(h.reason()).toBe('Not found in the stylesheets the canvas reads. Open a page that uses it to check it.');
    expect(h.restorePreview).toHaveBeenCalledOnce();
  });

  it('fails where a stylesheet has another value', async () => {
    const h = setup({ files: declared('#ffffff') });
    await run(11_000);
    expect(h.setStatus).toHaveBeenCalledExactlyOnceWith(
      id,
      'failed',
      `--clay: wanted ${VALUE}, declared as #ffffff in src/app.css`,
    );
  });

  it('reloads a screen for it once, however often its page loads afterwards', async () => {
    let loads = 1;
    const reload = vi.fn(() => {
      loads += 1;
    });
    const h = setup({ pages: { loads: () => loads, inUse: () => false, reload } });
    await run(30_000);
    expect(reload).toHaveBeenCalledTimes(1);
    // The person reloads the page: it is looked at again, with no reload of the canvas's own.
    loads += 1;
    h.rerender();
    await run(30_000);
    expect(reload).toHaveBeenCalledTimes(1);
    expect(h.stylesheets).toHaveBeenCalledTimes(2);
  });

  it('fails as any token does where a page has another value', async () => {
    const h = setup({ page: () => [{ name: '--clay', value: '#ffffff' }], files: declared(VALUE) });
    await run(11_000);
    expect(h.setStatus).toHaveBeenCalledExactlyOnceWith(id, 'failed', `--clay: wanted ${VALUE}, got #ffffff`);
    expect(h.stylesheets).not.toHaveBeenCalled();
  });

  it('goes to the stylesheets with no screen on the board, and waits while its screens are loading', async () => {
    const none = setup({ frames: [], connected: {}, files: declared(VALUE) });
    await run(11_000);
    expect(none.setStatus).toHaveBeenCalledOnce();
    const loading = setup({ connected: {}, files: declared(VALUE) });
    await run(11_000);
    expect(loading.setStatus).not.toHaveBeenCalled();
    expect(loading.stylesheets).not.toHaveBeenCalled();
  });

  it('waits, saying why, where the stylesheets can’t be asked', async () => {
    const h = setup({ files: null });
    await run(11_000);
    expect(h.setStatus).not.toHaveBeenCalled();
    expect(h.restorePreview).toHaveBeenCalledOnce();
    expect(h.reason()).toBe(NO_SCREEN_TO_CHECK);
  });

  it('is never verified by the stylesheets of a deployed site', async () => {
    const h = setup({ files: declared(VALUE), deployed: true });
    await run(15_000);
    expect(h.setStatus).not.toHaveBeenCalled();
    expect(h.stylesheets).not.toHaveBeenCalled();
  });
});
