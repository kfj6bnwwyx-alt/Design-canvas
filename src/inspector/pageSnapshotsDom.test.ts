// @vitest-environment happy-dom
import { afterEach, describe, expect, it, vi } from 'vitest';
import { MOST_WAIT, PageSnapshots } from './pageSnapshots.ts';

afterEach(() => vi.useRealTimers());

async function run(markup: string) {
  vi.useFakeTimers({ now: 0 });
  document.body.innerHTML = markup;
  const send = vi.fn();
  const snaps = new PageSnapshots(send, () => false, {});
  snaps.start();
  await vi.advanceTimersByTimeAsync(MOST_WAIT + 5000);
  return { send, snaps };
}

describe('PageSnapshots', () => {
  it('takes a settled page', async () => {
    const { send } = await run('<h1>Good app</h1>');
    expect(send).toHaveBeenCalledTimes(1);
    expect(send.mock.calls[0][0].html).toContain('Good app');
  });

  it('writes the page out when the browser has a moment to spare, not in the middle of its work', async () => {
    const idle: (() => void)[] = [];
    vi.stubGlobal('requestIdleCallback', (fn: () => void) => idle.push(fn));
    try {
      vi.useFakeTimers({ now: 0, toFake: ['setTimeout', 'setInterval', 'Date'] });
      document.body.innerHTML = '<h1>Good app</h1>';
      const send = vi.fn();
      new PageSnapshots(send, () => false, {}).start();
      await vi.advanceTimersByTimeAsync(MOST_WAIT + 5000);
      expect(send).not.toHaveBeenCalled();
      expect(idle.length).toBe(1);
      idle[0]();
      await vi.advanceTimersByTimeAsync(10);
      expect(send).toHaveBeenCalledTimes(1);
    } finally {
      vi.unstubAllGlobals();
    }
  });

  it("takes none while a dev server's error overlay is up", async () => {
    const { send } = await run('<h1>Good app</h1><vite-error-overlay></vite-error-overlay>');
    expect(send).not.toHaveBeenCalled();
  });

  it('takes none once told to stop', async () => {
    vi.useFakeTimers({ now: 0 });
    document.body.innerHTML = '<h1>Good app</h1>';
    const send = vi.fn();
    const snaps = new PageSnapshots(send, () => false, {});
    snaps.start();
    snaps.stop();
    await vi.advanceTimersByTimeAsync(MOST_WAIT + 5000);
    expect(send).not.toHaveBeenCalled();
  });
});
