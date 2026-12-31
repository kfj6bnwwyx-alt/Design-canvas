import { describe, expect, it } from 'vitest';
import { MAX_SNAPSHOT, parseSnapshotInfo, parseSnapshotUpload, snapshotId, snapshotMatch } from './snapshots.ts';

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

it('takes the fonts a page doesn’t use only as rules of fonts, and no more than there is room for', () => {
  const ok = { page: '/shop', width: 390, html: '<p>hi</p>', scrollY: 0 };
  const face = '@font-face { font-family: "Inter"; src: url("/a.woff2") format("woff2"); }';
  expect(parseSnapshotUpload({ ...ok, faces: `${face}\n${face}` })?.faces).toBe(`${face}\n${face}`);
  for (const faces of [
    `${face} p { color: red }`,
    '@font-face { font-family: "</style><script>"; }',
    '@import url(x);',
    '',
    7,
    `${face}\n`.repeat(2000),
  ])
    expect(parseSnapshotUpload({ ...ok, faces })).toEqual(ok);
});

it('takes the status a screen says its page was loaded with only as an HTTP status, and drops anything else', () => {
  const ok = { page: '/shop', width: 390, html: '<p>hi</p>', scrollY: 0 };
  expect(parseSnapshotUpload({ ...ok, status: 401 })).toEqual({ ...ok, status: 401 });
  for (const status of [null, 99, 600, 200.5, '401', Number.NaN, 1e9])
    expect(parseSnapshotUpload({ ...ok, status })).toEqual(ok);
});

it('reads the screen from a snapshot address, and nothing that could be a path', () => {
  expect(snapshotId('/__canvas-snapshot/f_12?v=3#canvas-last-seen')).toBe('f_12');
  expect(snapshotId('/__canvas-snapshot/../board')).toBeNull();
  expect(snapshotId('/__canvas-draft/f_12')).toBeNull();
});

describe('a listed snapshot', () => {
  const listed = { id: 'sabc', page: '/', width: 390, takenAt: 1, scrollY: 0 };

  it('has its size when the server said a whole number of bytes, and none otherwise', () => {
    expect(parseSnapshotInfo({ ...listed, size: 612_345 })?.size).toBe(612_345);
    for (const size of [-1, 1.5, '600000', undefined]) {
      expect(parseSnapshotInfo({ ...listed, size }), String(size)).toEqual(listed);
    }
  });
});

describe('the size cap', () => {
  it('counts bytes, not characters, so a file on disk is never past it', () => {
    const wide = 'é'.repeat(MAX_SNAPSHOT / 2 + 1);
    expect(wide.length).toBeLessThan(MAX_SNAPSHOT);
    expect(parseSnapshotUpload({ page: '/a', width: 1280, html: wide, scrollY: 0 })).toBeNull();
    expect(parseSnapshotUpload({ page: '/a', width: 1280, html: 'é'.repeat(1000), scrollY: 0 })).not.toBeNull();
  });
});

it('matches a screen to its snapshot by its page, keeping a hash route and dropping an anchor', () => {
  expect(snapshotMatch('/shop#reviews', 390)).toBe(snapshotMatch('/shop', 390));
  expect(snapshotMatch('/#/orders', 390)).not.toBe(snapshotMatch('/#/settings', 390));
  expect(parseSnapshotUpload({ page: '/#/orders', width: 390, html: '<p>x</p>', scrollY: 0 })?.page).toBe('/#/orders');
});

it('keeps how many elements a page has, when it says so as a count', () => {
  const ok = { page: '/', width: 390, html: '<p>hi</p>', scrollY: 0 };
  expect(parseSnapshotUpload({ ...ok, elements: 3000 })?.elements).toBe(3000);
  const listed = { id: 'sabc', page: '/', width: 390, takenAt: 1, scrollY: 0 };
  expect(parseSnapshotInfo({ ...listed, elements: 3000 })?.elements).toBe(3000);
  for (const elements of [-1, 1.5, '3000', null]) {
    expect(parseSnapshotUpload({ ...ok, elements })).not.toHaveProperty('elements');
    expect(parseSnapshotInfo({ ...listed, elements })).not.toHaveProperty('elements');
  }
});
