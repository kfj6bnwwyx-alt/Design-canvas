import { describe, expect, it } from 'vitest';
import { AppAddress } from './appAddress.ts';
import { Follower, PATIENCE } from './appFollower.ts';
import { announcedAddresses } from './devAddress.ts';

type Page = 'html' | 'json' | 'slow';

/** A machine of fake servers: which origins accept a connection, and how each answers a page. */
function machine() {
  const servers = new Map<string, Page>();
  const slow: (() => void)[] = [];
  return {
    servers,
    /** A slow compile finishing: every request held open answers with HTML. */
    warm(origin: string) {
      servers.set(origin, 'html');
      for (const release of slow.splice(0)) release();
    },
    probes: {
      answers: async (url: URL) => servers.has(url.origin),
      servesPage: (url: URL) => {
        const page = servers.get(url.origin);
        if (page !== 'slow') return Promise.resolve(page === 'html');
        return new Promise<boolean>((resolve) => slow.push(() => resolve(servers.get(url.origin) === 'html')));
      },
    },
  };
}

const TARGET = 'http://localhost:5173';
const API = 'http://localhost:8787';
const WEB = 'http://localhost:3001';
const OUTPUT = `[api] API server listening on port 8787\n[web]   - Local:        ${WEB}\n`;

function setUp(output = OUTPUT) {
  let now = 0;
  const m = machine();
  const app = new AppAddress(`${TARGET}/en/`, () => now);
  const follower = new Follower(app, m.probes, { grace: 3000, now: () => now });
  follower.heard();
  let found = announcedAddresses(output);
  return {
    m,
    app,
    announce: (more: string) => {
      found = announcedAddresses(output + more);
    },
    reach: async (ms = 2000) => {
      now += ms;
      const up = await follower.reach(found);
      await new Promise((r) => setTimeout(r, 0));
      return up;
    },
    follower,
  };
}

describe('Follower', () => {
  it('waits for a server still compiling its first page rather than settle for the API', async () => {
    const { m, app, reach } = setUp();
    m.servers.set(API, 'json');
    m.servers.set(WEB, 'slow');
    await reach();
    expect(await reach()).toBe(false);
    expect(await reach()).toBe(false);
    m.warm(WEB);
    await reach();
    expect(await reach()).toBe(true);
    expect(app.movedTo).toBe(WEB);
  });

  it('settles for one that answers, for now, and moves to the page server once it serves one', async () => {
    const { m, app, reach } = setUp();
    m.servers.set(API, 'json');
    m.servers.set(WEB, 'slow');
    await reach(4000);
    expect(await reach(PATIENCE)).toBe(true);
    expect(app.movedTo).toBe(API);
    m.warm(WEB);
    await reach();
    await reach();
    expect(app.movedTo).toBe(WEB);
    // Once on a page server it stays, whatever else comes up.
    m.servers.set('http://localhost:9999', 'html');
    await reach();
    expect(app.movedTo).toBe(WEB);
  });

  it('picks up a page server announced after the first move', async () => {
    const { m, app, reach, announce } = setUp('[api] API server listening on port 8787\n');
    m.servers.set(API, 'json');
    // The first look at a page is still under way when the status is given; the next one knows.
    await reach(4000);
    await reach();
    expect(app.movedTo).toBe(API);
    announce(`[web]   - Local:        ${WEB}\n`);
    m.servers.set(WEB, 'html');
    await reach();
    await reach();
    expect(app.movedTo).toBe(WEB);
  });

  it("goes back to the target's port only when it serves the page there twice running", async () => {
    const { m, app, reach } = setUp(`Local: ${WEB}/`);
    m.servers.set(WEB, 'html');
    await reach(4000);
    await reach();
    expect(app.movedTo).toBe(WEB);
    // Something else on the target's port: not a page, so not the app.
    m.servers.set(TARGET, 'json');
    await reach();
    await reach();
    expect(app.movedTo).toBe(WEB);
    m.servers.set(TARGET, 'html');
    await reach();
    expect(app.movedTo).toBe(WEB);
    await reach();
    expect(app.movedTo).toBeNull();
  });

  it('waits the grace again after going back, and a move back soon after is the same move', async () => {
    const { m, app, reach } = setUp(`Local: ${WEB}/`);
    m.servers.set(WEB, 'html');
    await reach(4000);
    await reach();
    expect(app.movedTo).toBe(WEB);
    const move = app.moveId;
    m.servers.set(TARGET, 'html');
    await reach();
    await reach();
    expect(app.movedTo).toBeNull();
    m.servers.delete(TARGET);
    expect(await reach(1000)).toBe(false);
    expect(app.movedTo).toBeNull();
    await reach(3000);
    expect(app.movedTo).toBe(WEB);
    expect(app.moveId).toBe(move);
  });
});
