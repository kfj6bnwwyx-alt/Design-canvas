import { describe, expect, it } from 'vitest';
import { NO_PRIVATE_SETTING } from '../shared/privateSelectors.ts';
import type { SnapshotInfo } from '../shared/snapshots.ts';
import {
  LIVE_GRACE,
  lastSeenLabel,
  parseSnapshotList,
  SAVE_GAP,
  type ShowInput,
  saveWait,
  showsSnapshot,
} from './snapshots.ts';

const snapshot: SnapshotInfo = { id: 's1', page: '/shop', width: 1280, takenAt: 0, scrollY: 0 };
const input = (s: Partial<ShowInput>): ShowInput => ({
  snapshot,
  path: '/shop',
  appUp: false,
  upAt: null,
  connected: false,
  now: 1000,
  ...s,
});

describe('showsSnapshot', () => {
  it('shows a screen its snapshot while the app is down', () => {
    expect(showsSnapshot(input({}))).toBe(true);
  });

  it('shows what it always did without one, for a draft, or before the canvas knows', () => {
    expect(showsSnapshot(input({ snapshot: null }))).toBe(false);
    expect(showsSnapshot(input({ path: '/__canvas-draft/home' }))).toBe(false);
    expect(showsSnapshot(input({ appUp: null }))).toBe(false);
  });

  it('goes live when the app comes back, once its page has loaded or the wait is over', () => {
    const back = { appUp: true, upAt: 1000 };
    expect(showsSnapshot(input({ ...back, now: 2000 }))).toBe(true);
    expect(showsSnapshot(input({ ...back, now: 2000, connected: true }))).toBe(false);
    expect(showsSnapshot(input({ ...back, now: 1000 + LIVE_GRACE }))).toBe(false);
    expect(showsSnapshot(input({ appUp: true, upAt: null }))).toBe(false);
  });
});

describe('showsSnapshot for a screen at rest', () => {
  it('shows the snapshot with the app up and its page connected: it is standing for the page', () => {
    const rest = { resting: true, appUp: true, upAt: null, connected: false, now: 5000 };
    expect(showsSnapshot(input(rest))).toBe(true);
    expect(showsSnapshot(input({ ...rest, appUp: null }))).toBe(true);
  });

  it('still shows nothing without a snapshot, and never for a draft', () => {
    expect(showsSnapshot(input({ resting: true, snapshot: null }))).toBe(false);
    expect(showsSnapshot(input({ resting: true, path: '/__canvas-draft/home' }))).toBe(false);
  });

  it('goes with the resting state, not with the page connecting, so it holds until the screen says it is live', () => {
    expect(showsSnapshot(input({ resting: true, appUp: true, connected: true }))).toBe(true);
    expect(showsSnapshot(input({ resting: false, appUp: true, connected: true }))).toBe(false);
  });
});

describe('lastSeenLabel', () => {
  const minute = 60_000;
  it('says how long ago, and why', () => {
    expect(lastSeenLabel(0, 30_000, false)).toBe('Last seen just now, app not running');
    expect(lastSeenLabel(0, minute, false)).toBe('Last seen 1 minute ago, app not running');
    expect(lastSeenLabel(0, 3 * 60 * minute + 5, false)).toBe('Last seen 3 hours ago, app not running');
    expect(lastSeenLabel(0, 49 * 60 * minute, true)).toBe('Last seen 2 days ago, loading the live page');
  });
});

describe('parseSnapshotList', () => {
  it("keeps only entries that read right, and isn't on unless the server says so", () => {
    const body = {
      on: true,
      snapshots: [snapshot, { id: '../x', page: '/', width: 1280, takenAt: 1, scrollY: 0 }, null],
    };
    expect(parseSnapshotList(body)).toEqual({ on: true, snapshots: [snapshot], leaveOut: NO_PRIVATE_SETTING });
    expect(parseSnapshotList(null)).toEqual({ on: false, snapshots: [], leaveOut: NO_PRIVATE_SETTING });
    expect(parseSnapshotList({ on: 'yes', snapshots: 'no' })).toEqual({
      on: false,
      snapshots: [],
      leaveOut: NO_PRIVATE_SETTING,
    });
  });
});

it('lets a screen send so often and no more, saying how long until it may', () => {
  expect(saveWait(undefined, 0)).toBe(0);
  expect(saveWait(1000, 1000 + SAVE_GAP - 1)).toBe(1);
  expect(saveWait(1000, 1000 + SAVE_GAP)).toBe(0);
});
