// @vitest-environment happy-dom
import { expect, it, vi } from 'vitest';
import type { ShellMessage } from '../shared/protocol.ts';
import type { FrameOrigins } from './frameOrigins.ts';
import { SnapshotStore } from './snapshotStore.ts';

// What a project leaves out of its snapshots (`.canvas/private.json`), as the board tells its screens.

const origins = { app: 'http://localhost:4501', draft: 'http://localhost:4502' } as FrameOrigins;
const page = { type: 'page-snapshot', url: 'http://localhost:4501/a', html: '<p>a</p>', scrollY: 0 } as const;
const flush = async () => {
  for (let i = 0; i < 12; i++) await new Promise((r) => setTimeout(r, 0));
};

async function open(leaveOut: unknown) {
  const server = { leaveOut, bodies: [] as { leftOut?: string[] }[], refuse: '' };
  const fetchFn = vi.fn(async (url: string, init?: RequestInit) => {
    if (url.endsWith('/app')) return Response.json({ up: true });
    if (init?.method !== 'PUT') return Response.json({ on: true, snapshots: [], leaveOut: server.leaveOut });
    server.bodies.push(JSON.parse(String(init.body)));
    if (server.refuse) return Response.json({ error: server.refuse }, { status: 422 });
    return Response.json({ id: 's1', page: '/a', width: 1280, takenAt: 1, scrollY: 0 });
  });
  const store = new SnapshotStore(fetchFn as unknown as typeof fetch, () => 100_000, 0);
  const sent: ShellMessage[] = [];
  store.pageReady('f1', origins.app, origins, (m) => sent.push(m));
  await flush();
  return { server, store, sent };
}

it('tells each screen what to leave out, and passes on what its page left out', async () => {
  const { server, store, sent } = await open({ selectors: ['.name'], problem: null });
  expect(sent).toEqual([expect.objectContaining({ type: 'keep-snapshots', leaveOut: ['.name'] })]);
  store.save('f1', { ...page, leftOut: ['.name'] }, origins.app, origins, 1280);
  await flush();
  expect(server.bodies[0].leftOut).toEqual(['.name']);
});

it('tells open screens again when it changes, and only then', async () => {
  const { server, store, sent } = await open(undefined);
  await store.settingChanged();
  expect(sent).toHaveLength(1);
  server.leaveOut = { selectors: ['#balance'], problem: null };
  await store.settingChanged();
  expect(sent[1]).toMatchObject({ type: 'keep-snapshots', leaveOut: ['#balance'] });
});

it('keeps nothing while the setting has a problem, a selector no browser takes among them, and says why', async () => {
  const { server, store, sent } = await open({ selectors: ['.ok', 'p:nonsense('], problem: null });
  // Not balanced, so not even a list: what the server would never send is no setting here, and it refuses the rest.
  expect(store.problem()).toBeNull();
  server.leaveOut = { selectors: ['.ok', '..name'], problem: null };
  await store.settingChanged();
  expect(store.problem()).toContain('“..name”');
  store.save('f1', page, origins.app, origins, 1280);
  await flush();
  expect(server.bodies).toEqual([]);
  const before = sent.length;
  server.leaveOut = { selectors: ['.ok'], problem: null };
  await store.settingChanged();
  expect(store.problem()).toBeNull();
  expect(sent.slice(before)).toEqual([expect.objectContaining({ leaveOut: ['.ok'] }), { type: 'snapshot-again' }]);
});

it('says why the server wouldn’t keep a page that still has what is private in it, until one is kept', async () => {
  const { server, store } = await open({ selectors: ['.ok'], problem: null });
  server.refuse = 'This page still has what it marks private in it, so it isn’t kept.';
  const refused = vi.fn();
  store.subscribe(refused);
  store.save('f1', page, origins.app, origins, 1280);
  await flush();
  expect(store.refused()).toBe('No last-seen page is kept of /a: it still has what it marks private in it.');
  expect(refused).toHaveBeenCalled();
});
