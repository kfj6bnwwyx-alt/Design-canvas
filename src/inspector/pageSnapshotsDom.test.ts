// @vitest-environment happy-dom
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { type HandsOff, STILL } from './handsOff.ts';
import { EVERY, EVERY_NEW_PAGE, JITTER, MOST_WAIT, PageSnapshots, QUIET, RECOVER } from './pageSnapshots.ts';
import { type RequestEntry, RequestWatch } from './requestWatch.ts';

const START = location.href;

afterEach(() => vi.useRealTimers());

async function run(markup: string) {
  vi.useFakeTimers({ now: 0 });
  document.body.innerHTML = markup;
  const send = vi.fn();
  const snaps = new PageSnapshots(
    send,
    () => false,
    {},
    () => true,
  );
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

  it('says how many elements the page it wrote out has', async () => {
    const { send } = await run('<ul><li>a</li><li>b</li></ul>');
    expect(send.mock.calls[0][0].elements).toBeGreaterThanOrEqual(4);
  });

  it('takes the page again when asked, though it looks as it did, once the usual spacing allows', async () => {
    const { send, snaps } = await run('<h1>Good app</h1>');
    expect(send).toHaveBeenCalledTimes(1);
    // Nothing changed, so by itself nothing more is sent.
    await vi.advanceTimersByTimeAsync(EVERY * 2);
    expect(send).toHaveBeenCalledTimes(1);
    snaps.again();
    await vi.advanceTimersByTimeAsync(EVERY + 5000);
    expect(send).toHaveBeenCalledTimes(2);
    expect(send.mock.calls[1][0].html).toBe(send.mock.calls[0][0].html);
  });

  it('takes one at once when the board asks, marked fresh, though one was just sent and nothing changed', async () => {
    const { send, snaps } = await run('<h1>Good app</h1>');
    expect(send).toHaveBeenCalledTimes(1);
    expect(send.mock.calls[0][0].fresh).toBeUndefined();
    snaps.now();
    await vi.advanceTimersByTimeAsync(50);
    expect(send).toHaveBeenCalledTimes(2);
    expect(send.mock.calls[1][0].fresh).toBe(true);
  });

  it('sends nothing for a board that asked while the screen is in use', async () => {
    vi.useFakeTimers({ now: 0 });
    document.body.innerHTML = '<h1>Good app</h1>';
    const send = vi.fn();
    const snaps = new PageSnapshots(
      send,
      () => true,
      {},
      () => true,
    );
    snaps.start();
    snaps.now();
    await vi.advanceTimersByTimeAsync(100);
    expect(send).not.toHaveBeenCalled();
  });

  it('writes the page out when the browser has a moment to spare, not in the middle of its work', async () => {
    const idle: (() => void)[] = [];
    vi.stubGlobal('requestIdleCallback', (fn: () => void) => idle.push(fn));
    try {
      vi.useFakeTimers({ now: 0, toFake: ['setTimeout', 'setInterval', 'Date'] });
      document.body.innerHTML = '<h1>Good app</h1>';
      const send = vi.fn();
      new PageSnapshots(
        send,
        () => false,
        {},
        () => true,
      ).start();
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

  it('says the status its own load got, so the server judges it by that load: a success where nothing says otherwise', async () => {
    vi.useFakeTimers({ now: 0, toFake: ['setTimeout', 'setInterval', 'Date'] });
    const status = vi.spyOn(performance, 'getEntriesByType').mockReturnValue([{ responseStatus: 401 }] as never);
    document.body.innerHTML = '<h1>Please sign in</h1>';
    const send = vi.fn();
    new PageSnapshots(
      send,
      () => false,
      {},
      () => true,
    ).start();
    await vi.advanceTimersByTimeAsync(MOST_WAIT + 5000);
    status.mockRestore();
    expect(send.mock.calls[0][0]).toMatchObject({ type: 'page-snapshot', status: 401 });
    const { send: plain } = await run('<h1>Good app</h1>');
    expect(plain.mock.calls[0][0].status).toBe(200);
  });

  describe('when, by the delay the board gives the screen', () => {
    /** A still page whose own nodes last changed `changedAt` ms after it was started with `delay`. */
    async function stillPage(delay: number, changedAt = 0) {
      vi.useFakeTimers({ now: 0, toFake: ['setTimeout', 'setInterval', 'Date'] });
      vi.spyOn(Math, 'random').mockReturnValue(0.99);
      document.body.innerHTML = '<h1>Good app</h1>';
      const send = vi.fn();
      new PageSnapshots(
        send,
        () => false,
        {},
        () => true,
      ).start(delay);
      if (changedAt) {
        await vi.advanceTimersByTimeAsync(changedAt);
        (document.querySelector('h1') as HTMLElement).textContent = 'Good app, loaded';
      }
      return send;
    }
    afterEach(() => vi.restoreAllMocks());

    it("puts it off by the screen's own delay, the same on every load, not one picked anew", async () => {
      const send = await stillPage(300);
      await vi.advanceTimersByTimeAsync(QUIET + 300 - 50);
      expect(send).not.toHaveBeenCalled();
      await vi.advanceTimersByTimeAsync(150);
      expect(send).toHaveBeenCalledTimes(1);
    });

    it('takes it as soon as it is due, not at the next look, so a page that reloads every few seconds is taken', async () => {
      const send = await stillPage(0, 500);
      await vi.advanceTimersByTimeAsync(QUIET - 100);
      expect(send).not.toHaveBeenCalled();
      await vi.advanceTimersByTimeAsync(200);
      expect(send).toHaveBeenCalledTimes(1);
    });

    it('holds a delay to the spread, whatever it is told', async () => {
      const send = await stillPage(1e9);
      await vi.advanceTimersByTimeAsync(QUIET + JITTER - 100);
      expect(send).not.toHaveBeenCalled();
      await vi.advanceTimersByTimeAsync(200);
      expect(send).toHaveBeenCalledTimes(1);
      const unsaid = await stillPage(Number.NaN);
      await vi.advanceTimersByTimeAsync(QUIET + 100);
      expect(unsaid).toHaveBeenCalledTimes(1);
    });
  });

  it("takes none while a dev server's error overlay is up", async () => {
    const { send } = await run('<h1>Good app</h1><vite-error-overlay></vite-error-overlay>');
    expect(send).not.toHaveBeenCalled();
  });

  it('takes none once told to stop', async () => {
    vi.useFakeTimers({ now: 0 });
    document.body.innerHTML = '<h1>Good app</h1>';
    const send = vi.fn();
    const snaps = new PageSnapshots(
      send,
      () => false,
      {},
      () => true,
    );
    snaps.start();
    snaps.stop();
    await vi.advanceTimersByTimeAsync(MOST_WAIT + 5000);
    expect(send).not.toHaveBeenCalled();
  });
});

describe('PageSnapshots of a page still arriving', () => {
  it('takes none until the page has arrived, then takes it', async () => {
    vi.useFakeTimers({ now: 0, toFake: ['setTimeout', 'setInterval', 'Date'] });
    document.body.innerHTML = '<h1>Coming in</h1>';
    const send = vi.fn();
    let arrived = false;
    new PageSnapshots(
      send,
      () => false,
      {},
      () => arrived,
    ).start(0);
    await vi.advanceTimersByTimeAsync(MOST_WAIT + 5000);
    expect(send).not.toHaveBeenCalled();
    arrived = true;
    await vi.advanceTimersByTimeAsync(3000);
    expect(send).toHaveBeenCalledTimes(1);
  });
});

describe('PageSnapshots of a broken page', () => {
  it('takes nothing of a page whose own load was an error, though the server answers', async () => {
    vi.useFakeTimers({ now: 0, toFake: ['setTimeout', 'setInterval', 'Date'] });
    const status = vi.spyOn(performance, 'getEntriesByType').mockReturnValue([{ responseStatus: 500 }] as never);
    document.body.innerHTML = '<h1>Internal Server Error</h1>';
    const send = vi.fn();
    new PageSnapshots(
      send,
      () => false,
      {},
      () => true,
    ).start();
    await vi.advanceTimersByTimeAsync(MOST_WAIT + 5000);
    status.mockRestore();
    expect(send).not.toHaveBeenCalled();
  });

  it('nor of a blank document', async () => {
    const { send } = await run('<script>1</script>');
    expect(send).not.toHaveBeenCalled();
  });
});

describe('PageSnapshots looking at a page it declines', () => {
  /** Count the walks of the page (each reads the body's children once) until the returned stop is called. */
  function countWalks() {
    let proto: object | null = document.body;
    while (proto && !Object.hasOwn(proto, 'childNodes')) proto = Object.getPrototypeOf(proto);
    const owner = proto as object;
    const read = Object.getOwnPropertyDescriptor(owner, 'childNodes') as PropertyDescriptor;
    const count = { walks: 0 };
    Object.defineProperty(owner, 'childNodes', {
      ...read,
      get(this: Node) {
        if (this === document.body) count.walks++;
        return read.get?.call(this);
      },
    });
    return { count, restore: () => Object.defineProperty(owner, 'childNodes', read) };
  }

  /** 60 s of a page it declines to take, from 30 s in: how many looks and walks. */
  async function declined(markup: string, inUse = () => false, start = (s: PageSnapshots) => s.start(0)) {
    vi.useFakeTimers({ now: 0, toFake: ['setTimeout', 'setInterval', 'Date'] });
    document.body.innerHTML = markup;
    const snaps = new PageSnapshots(vi.fn(), inUse, {}, () => true);
    start(snaps);
    await vi.advanceTimersByTimeAsync(30_000);
    const looks = vi.spyOn(globalThis, 'setTimeout');
    const { count, restore } = countWalks();
    await vi.advanceTimersByTimeAsync(60_000);
    restore();
    return { looks: looks.mock.calls.length, walks: count.walks };
  }
  afterEach(() => vi.restoreAllMocks());

  it('looks at a page whose own load was a server error once in 2 s at most, never walking it for that', async () => {
    vi.spyOn(performance, 'getEntriesByType').mockReturnValue([{ responseStatus: 500, name: location.href }] as never);
    const { looks, walks } = await declined('<h1>Internal Server Error</h1>');
    expect(looks).toBeLessThanOrEqual(31);
    expect(walks).toBe(0);
  });

  it("looks at a dev server's error overlay once in 2 s at most, never walking the page for that", async () => {
    const { looks, walks } = await declined('<h1>App</h1><vite-error-overlay></vite-error-overlay>');
    expect(looks).toBeLessThanOrEqual(31);
    expect(walks).toBe(0);
  });

  it('looks at a blank document, and walks it, once in 2 s at most', async () => {
    const { looks, walks } = await declined('<script>1</script>');
    expect(looks).toBeLessThanOrEqual(31);
    expect(walks).toBeLessThanOrEqual(31);
  });

  it('looks at a screen in use once in 2 s at most', async () => {
    const { looks } = await declined('<h1>Good app</h1>', () => true);
    expect(looks).toBeLessThanOrEqual(31);
  });

  it('looks once in 2 s at most while the browser has no moment to spare for writing it out', async () => {
    vi.stubGlobal('requestIdleCallback', () => 0);
    try {
      const { looks } = await declined('<h1>Good app</h1>');
      expect(looks).toBeLessThanOrEqual(31);
    } finally {
      vi.unstubAllGlobals();
    }
  });

  it('looks at a page left showing what broke in an outage, and walks it, once in 2 s at most', async () => {
    vi.useFakeTimers({ now: 0, toFake: ['setTimeout', 'setInterval', 'Date'] });
    document.body.innerHTML = '<h1>Good app</h1><p>With plenty of words on it, as a page has.</p>';
    const send = vi.fn();
    const snaps = new PageSnapshots(
      send,
      () => false,
      {},
      () => true,
    );
    snaps.start(0);
    await vi.advanceTimersByTimeAsync(10_000);
    expect(send).toHaveBeenCalledTimes(1);
    snaps.stop();
    document.body.innerHTML = '<h1>Something went wrong</h1>';
    await vi.advanceTimersByTimeAsync(100);
    snaps.start(0);
    // Past the minute after which it asks whether the page has come right again, which it hasn't.
    await vi.advanceTimersByTimeAsync(70_000);
    const looks = vi.spyOn(globalThis, 'setTimeout');
    const { count, restore } = countWalks();
    await vi.advanceTimersByTimeAsync(60_000);
    restore();
    expect(send).toHaveBeenCalledTimes(1);
    expect(looks.mock.calls.length).toBeLessThanOrEqual(31);
    expect(count.walks).toBeLessThanOrEqual(31);
  });
});

describe('PageSnapshots after an outage', () => {
  const skip = (el: Element) => el.localName.startsWith('canvas-inspector');

  async function outage(change: () => void, before: () => void = () => {}, gap = 1000) {
    vi.useFakeTimers({ now: 0, toFake: ['setTimeout', 'setInterval', 'Date'] });
    history.replaceState(null, '', '/shop');
    document.body.innerHTML = '<h1 id="s">Good app</h1><canvas-inspector-box></canvas-inspector-box>';
    const send = vi.fn();
    const snaps = new PageSnapshots(
      send,
      () => false,
      { skip },
      () => true,
    );
    // The screen's delay as the board gives it: the whole spread, so the next is due well after the stop.
    snaps.start(JITTER);
    await vi.advanceTimersByTimeAsync(MOST_WAIT + 5000);
    expect(send).toHaveBeenCalledTimes(1);
    before();
    await vi.advanceTimersByTimeAsync(gap);
    snaps.stop();
    change();
    await vi.advanceTimersByTimeAsync(100);
    snaps.start();
    return { send, snaps };
  }

  const later = async (text: string) => {
    (document.getElementById('s') as HTMLElement).textContent = text;
    await vi.advanceTimersByTimeAsync(EVERY * 3 + JITTER);
  };

  it('takes no more of a page left showing what broke while the app was down', async () => {
    const { send } = await outage(() => {
      (document.getElementById('s') as HTMLElement).textContent = 'Something went wrong';
    });
    await later('Something went wrong');
    expect(send).toHaveBeenCalledTimes(1);
  });

  it('counts a change in the seconds before it was told to stop, as the board learns of an outage late', async () => {
    const { send } = await outage(
      () => {},
      () => {
        (document.getElementById('s') as HTMLElement).textContent = 'Something went wrong';
      },
    );
    await later('Something went wrong');
    expect(send).toHaveBeenCalledTimes(1);
  });

  it('nor of one showing an error of the same size as what it had', async () => {
    const { send } = await outage(() => {
      (document.getElementById('s') as HTMLElement).textContent = 'Failed to fetch';
    });
    await later('Failed to fetch');
    expect(send).toHaveBeenCalledTimes(1);
  });

  it('takes again once the app has been up a minute and the page looks like its last good one (a clock)', async () => {
    const tick = (t: string) => {
      (document.getElementById('s') as HTMLElement).textContent = `Good app ${t}`;
    };
    const { send } = await outage(
      () => tick('12:00:09'),
      () => tick('12:00:01'),
    );
    tick('12:00:40');
    await vi.advanceTimersByTimeAsync(RECOVER - 10_000);
    expect(send).toHaveBeenCalledTimes(1);
    await later('Good app 12:03:00');
    expect(send).toHaveBeenCalledTimes(2);
  });

  it('carries on when the last change came well before it was told to stop', async () => {
    const { send } = await outage(
      () => {},
      () => {
        (document.getElementById('s') as HTMLElement).textContent = 'An ordinary change';
      },
      30_000,
    );
    await later('Changed after');
    expect(send).toHaveBeenCalledTimes(2);
  });

  it('carries on at once when nothing on the page changed while the app was down', async () => {
    const { send } = await outage(() => {});
    await later('Changed after');
    expect(send).toHaveBeenCalledTimes(2);
  });

  it("doesn't count the canvas's own nodes changing as the page changing", async () => {
    const { send } = await outage(() => {
      document.querySelector('canvas-inspector-box')?.setAttribute('style', 'left:4px');
    });
    await later('Changed after');
    expect(send).toHaveBeenCalledTimes(2);
  });

  it('carries on once the page goes to another address', async () => {
    const { send } = await outage(() => {
      (document.getElementById('s') as HTMLElement).textContent = 'Something went wrong';
    });
    history.pushState(null, '', '/shop/2');
    await later('Page two');
    expect(send).toHaveBeenCalledTimes(2);
  });
});

describe('PageSnapshots after an outage, of a page that grew or shrank', () => {
  const shop = '<header><h1>Our shop</h1></header><main><h2>New arrivals</h2><ul id="s"><li>Lamp</li></ul></main>';
  const rows = (n: number) => '<li>Another thing to buy today</li>'.repeat(n);

  async function outage(start: string, change: () => void) {
    vi.useFakeTimers({ now: 0, toFake: ['setTimeout', 'setInterval', 'Date'] });
    history.replaceState(null, '', '/shop');
    document.body.innerHTML = start;
    const send = vi.fn();
    const snaps = new PageSnapshots(
      send,
      () => false,
      {},
      () => true,
    );
    snaps.start();
    await vi.advanceTimersByTimeAsync(MOST_WAIT + 5000);
    snaps.stop();
    change();
    await vi.advanceTimersByTimeAsync(100);
    snaps.start();
    await vi.advanceTimersByTimeAsync(EVERY * 3 + JITTER);
    return send;
  }

  const list = () => document.getElementById('s') as HTMLElement;

  it('takes a feed that grew a lot, since it still says its headings', async () => {
    const send = await outage(shop, () => list().insertAdjacentHTML('beforeend', rows(40)));
    expect(send).toHaveBeenCalledTimes(2);
  });

  it('takes a list that shrank a lot, since it still says its headings', async () => {
    const send = await outage(shop.replace('<li>Lamp</li>', rows(40)), () => {
      list().innerHTML = '<li>Lamp</li>';
    });
    expect(send).toHaveBeenCalledTimes(2);
  });

  it('keeps the good one where the content went and only the layout heading is left', async () => {
    const send = await outage(shop.replace('<li>Lamp</li>', rows(40)), () => {
      (document.querySelector('main') as HTMLElement).innerHTML = '<p>Oops.</p>';
    });
    expect(send).toHaveBeenCalledTimes(1);
  });

  it('keeps the good one where a page with one heading shrank', async () => {
    const send = await outage(`<h1>Our shop</h1><ul id="s">${rows(40)}</ul>`, () => {
      list().innerHTML = '<li>Oops.</li>';
    });
    expect(send).toHaveBeenCalledTimes(1);
  });

  it('keeps the good one where a page grew but says something new as an alert', async () => {
    const send = await outage(shop, () => {
      list().insertAdjacentHTML('beforeend', `${rows(40)}<li role="alert">Your session ended.</li>`);
    });
    expect(send).toHaveBeenCalledTimes(1);
  });

  it('keeps the good one where a page grew with error wording', async () => {
    const send = await outage(shop, () => {
      list().insertAdjacentHTML('beforeend', `${rows(40)}<li>Failed to load</li>`);
    });
    expect(send).toHaveBeenCalledTimes(1);
  });

  it('keeps the good one where a page with no headings grew, which says nothing to go by', async () => {
    const send = await outage('<ul id="s"><li>Lamp</li></ul>', () => list().insertAdjacentHTML('beforeend', rows(40)));
    expect(send).toHaveBeenCalledTimes(1);
  });
});

describe('PageSnapshots of a page whose own requests failed', () => {
  beforeEach(() => history.replaceState(null, '', START));

  const request = (e: Partial<RequestEntry>): RequestEntry => ({
    name: `${location.origin}/api/orders?page=1`,
    initiatorType: 'fetch',
    responseStatus: 500,
    duration: 12,
    endedAt: 0,
    ...e,
  });

  async function taken(requests: RequestWatch) {
    vi.useFakeTimers({ now: 0, toFake: ['setTimeout', 'setInterval', 'Date'] });
    document.body.innerHTML = '<h1>Could not load your orders</h1>';
    const send = vi.fn();
    new PageSnapshots(
      send,
      () => false,
      {},
      () => true,
      requests,
    ).start();
    await vi.advanceTimersByTimeAsync(MOST_WAIT + 5000);
    return send;
  }

  it('says no better than a 424, which the server keeps only where there is no good snapshot', async () => {
    const requests = new RequestWatch(location.origin);
    requests.note(request({}));
    expect((await taken(requests)).mock.calls[0][0].status).toBe(424);
  });

  it('says what its own load did once the address that failed has been answered', async () => {
    const requests = new RequestWatch(location.origin);
    requests.note(request({}));
    requests.note(request({ name: `${location.origin}/api/orders?page=2`, responseStatus: 200, endedAt: 5 }));
    expect((await taken(requests)).mock.calls[0][0].status).toBe(200);
  });

  it('is not held back by a beacon to another site, nor a request cut short for long', async () => {
    const requests = new RequestWatch(location.origin);
    requests.note(request({ name: 'https://stats.example.com/collect', responseStatus: 0, duration: 3 }));
    requests.note(request({ responseStatus: 0, duration: 8000 }));
    expect((await taken(requests)).mock.calls[0][0].status).toBe(200);
  });
});

describe('PageSnapshots of a page whose requests fail after its good snapshot', () => {
  it('sends no more while they have failed, and goes on once the address answers', async () => {
    vi.useFakeTimers({ now: 0, toFake: ['setTimeout', 'setInterval', 'Date'] });
    history.replaceState(null, '', START);
    document.body.innerHTML = '<h1 id="s">Orders: 3</h1>';
    const requests = new RequestWatch(location.origin);
    const send = vi.fn();
    new PageSnapshots(
      send,
      () => false,
      {},
      () => true,
      requests,
    ).start(JITTER);
    await vi.advanceTimersByTimeAsync(MOST_WAIT + 5000);
    expect(send).toHaveBeenCalledTimes(1);
    expect(send.mock.calls[0][0].status).toBe(200);

    const api = `${location.origin}/api/orders`;
    const done = (status: number, endedAt: number): RequestEntry => ({
      name: api,
      initiatorType: 'fetch',
      responseStatus: status,
      duration: 5,
      endedAt,
    });
    requests.note(done(500, Date.now()));
    (document.getElementById('s') as HTMLElement).textContent = 'Could not load orders';
    await vi.advanceTimersByTimeAsync(EVERY * 3 + JITTER);
    expect(send).toHaveBeenCalledTimes(1);

    requests.note(done(200, Date.now()));
    (document.getElementById('s') as HTMLElement).textContent = 'Orders: 4';
    await vi.advanceTimersByTimeAsync(JITTER + QUIET + 1000);
    expect(send).toHaveBeenCalledTimes(2);
    expect(send.mock.calls[1][0].status).toBe(200);
  });
});

describe('PageSnapshots after an outage, for a page that makes requests', () => {
  const answered = (at: number, name = `${location.origin}/api/orders`): RequestEntry => ({
    name,
    initiatorType: 'fetch',
    responseStatus: 200,
    duration: 9,
    endedAt: at,
  });

  async function outage(requests: RequestWatch) {
    vi.useFakeTimers({ now: 0, toFake: ['setTimeout', 'setInterval', 'Date'] });
    history.replaceState(null, '', '/shop');
    document.body.innerHTML = '<h1 id="s">Good app</h1>';
    const send = vi.fn();
    const snaps = new PageSnapshots(
      send,
      () => false,
      {},
      () => true,
      requests,
    );
    snaps.start(JITTER);
    await vi.advanceTimersByTimeAsync(MOST_WAIT + 5000);
    expect(send).toHaveBeenCalledTimes(1);
    // Most of the minute between snapshots, so the next is due soon after the app is back: well before `RECOVER`.
    await vi.advanceTimersByTimeAsync(EVERY - 5000);
    snaps.stop();
    (document.getElementById('s') as HTMLElement).textContent = 'Something went wrong';
    await vi.advanceTimersByTimeAsync(100);
    snaps.start();
    return send;
  }

  const later = async (text: string) => {
    (document.getElementById('s') as HTMLElement).textContent = text;
    await vi.advanceTimersByTimeAsync(JITTER + QUIET + 10_000);
  };

  it('is good again once a request of its own is answered after the app is back, not a minute on', async () => {
    const requests = new RequestWatch(location.origin);
    const send = await outage(requests);
    requests.note(answered(Date.now() + 500));
    await later('Orders: 4');
    expect(send).toHaveBeenCalledTimes(2);
    expect(JITTER + QUIET + 10_000).toBeLessThan(RECOVER);
  });

  it('is not good while a request it made since the app came back has failed', async () => {
    const requests = new RequestWatch(location.origin);
    const send = await outage(requests);
    requests.note({ ...answered(Date.now() + 500), responseStatus: 500 });
    await later('Could not load orders');
    expect(send).toHaveBeenCalledTimes(1);
  });

  it('goes by its shape, as before, when it makes no request', async () => {
    const send = await outage(new RequestWatch(location.origin));
    await later('Orders: 4');
    expect(send).toHaveBeenCalledTimes(1);
  });
});

describe('a screen in use', () => {
  /** `HandsOff` with the last thing done in the page told by the test, as no script can make a trusted event. */
  async function used(inUse = () => true) {
    vi.useFakeTimers({ now: 0 });
    document.body.innerHTML = '<h1>Orders</h1><input id="q">';
    let touched = 0;
    const hands = { follow: vi.fn(), still: () => Date.now() - touched >= STILL } as unknown as HandsOff;
    const send = vi.fn();
    const requests = new RequestWatch(location.origin);
    new PageSnapshots(send, inUse, {}, () => true, requests, hands).start(0);
    const change = (text: string) => {
      (document.querySelector('h1') as HTMLElement).textContent = text;
    };
    return { send, change, touch: () => (touched = Date.now()) };
  }

  it('is taken once it has been left still, though nobody let go of it', async () => {
    const { send } = await used();
    await vi.advanceTimersByTimeAsync(STILL - 100);
    expect(send).not.toHaveBeenCalled();
    await vi.advanceTimersByTimeAsync(5000);
    expect(send).toHaveBeenCalledTimes(1);
  });

  it('is never taken while someone types in it, however long that goes on', async () => {
    const { send, touch } = await used();
    for (let i = 0; i < 90; i++) {
      touch();
      await vi.advanceTimersByTimeAsync(1000);
    }
    expect(send).not.toHaveBeenCalled();
  });

  it('is taken again at the page someone went to, without waiting out the minute', async () => {
    const { send, change } = await used();
    await vi.advanceTimersByTimeAsync(10_000);
    expect(send).toHaveBeenCalledTimes(1);
    history.pushState(null, '', '/orders/7');
    change('Order 7');
    await vi.advanceTimersByTimeAsync(EVERY_NEW_PAGE + QUIET);
    history.replaceState(null, '', START);
    expect(send).toHaveBeenCalledTimes(2);
    expect(send.mock.calls[1][0].url).toMatch(/\/orders\/7$/);
  });

  it('waits as before for a page nobody uses that changes its own address', async () => {
    const { send, change } = await used(() => false);
    await vi.advanceTimersByTimeAsync(10_000);
    expect(send).toHaveBeenCalledTimes(1);
    history.pushState(null, '', '/ticker?n=2');
    change('Tick 2');
    await vi.advanceTimersByTimeAsync(EVERY_NEW_PAGE + QUIET + 5000);
    expect(send).toHaveBeenCalledTimes(1);
    await vi.advanceTimersByTimeAsync(EVERY);
    history.replaceState(null, '', START);
    expect(send).toHaveBeenCalledTimes(2);
  });
});

it('takes a page again at once, left out as the project now asks, when what it names changes', async () => {
  const { send, snaps } = await run('<h1>Team</h1><p class="who">Jane</p>');
  expect(send).toHaveBeenCalledTimes(1);
  expect(send.mock.calls[0][0].leftOut).toBeUndefined();
  snaps.start(0, ['.who']);
  await vi.advanceTimersByTimeAsync(QUIET + JITTER + 1000);
  snaps.start(0, []);
  expect(send).toHaveBeenCalledTimes(2);
  expect(send.mock.calls[1][0]).toMatchObject({ leftOut: ['.who'] });
  expect(send.mock.calls[1][0].html).not.toContain('Jane');
});
