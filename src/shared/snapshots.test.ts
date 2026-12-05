import { expect, it } from 'vitest';
import { MAX_SNAPSHOT, parseSnapshotUpload, snapshotId } from './snapshots.ts';

it('takes a snapshot only as the shell would send it', () => {
  const ok = { page: '/shop?x=1#y', width: 390, html: '<p>hi</p>', scrollY: 12.4 };
  expect(parseSnapshotUpload(ok)).toEqual({ ...ok, page: '/shop?x=1', scrollY: 12 });
  for (const bad of [
    { ...ok, page: '//elsewhere.example/' },
    { ...ok, page: 'https://elsewhere.example/' },
    { ...ok, html: '' },
    { ...ok, html: 'x'.repeat(MAX_SNAPSHOT + 1) },
    { ...ok, scrollY: -1 },
    { ...ok, scrollY: Number.NaN },
    { ...ok, width: 12.5 },
    { ...ok, width: 50 },
    null,
    'html',
  ])
    expect(parseSnapshotUpload(bad)).toBeNull();
});

it('reads the screen from a snapshot address, and nothing that could be a path', () => {
  expect(snapshotId('/__canvas-snapshot/f_12?v=3#canvas-last-seen')).toBe('f_12');
  expect(snapshotId('/__canvas-snapshot/../board')).toBeNull();
  expect(snapshotId('/__canvas-draft/f_12')).toBeNull();
});
