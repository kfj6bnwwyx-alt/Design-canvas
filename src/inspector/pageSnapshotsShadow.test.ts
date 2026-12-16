// @vitest-environment happy-dom
// In a file of its own: the early script's root control is taken once, by the first snapshots started in the page.
import { afterEach, describe, expect, it, vi } from 'vitest';
import { EVERY, JITTER, MOST_WAIT, PageSnapshots } from './pageSnapshots.ts';
import { ROOTS_KEY, wrapAttachShadow } from './shadowWrap.ts';

afterEach(() => vi.useRealTimers());

describe('PageSnapshots of a page drawn in shadow roots', () => {
  it('takes it again after a change inside an open shadow root, one made after it started included', async () => {
    vi.useFakeTimers({ now: 0, toFake: ['setTimeout', 'setInterval', 'Date'] });
    const control = wrapAttachShadow(window);
    Reflect.set(window, ROOTS_KEY, control);
    document.body.innerHTML = '<my-app></my-app><late-part></late-part>';
    const app = document.querySelector('my-app') as HTMLElement;
    app.attachShadow({ mode: 'open' }).innerHTML = '<h1>Loading…</h1>';
    const send = vi.fn();
    new PageSnapshots(
      send,
      () => false,
      {},
      () => true,
    ).start();
    await vi.advanceTimersByTimeAsync(MOST_WAIT + 5000);
    expect(send).toHaveBeenCalledTimes(1);
    (app.shadowRoot?.querySelector('h1') as HTMLElement).textContent = 'Your 12 orders';
    await vi.advanceTimersByTimeAsync(EVERY * 2 + JITTER);
    expect(send).toHaveBeenCalledTimes(2);
    const late = (document.querySelector('late-part') as HTMLElement).attachShadow({ mode: 'open' });
    late.innerHTML = '<p>Made later</p>';
    await vi.advanceTimersByTimeAsync(EVERY * 4 + JITTER);
    expect(send).toHaveBeenCalledTimes(3);
    late.innerHTML = '<p>Changed later</p>';
    await vi.advanceTimersByTimeAsync(EVERY * 8 + JITTER);
    expect(send).toHaveBeenCalledTimes(4);
  });
});
