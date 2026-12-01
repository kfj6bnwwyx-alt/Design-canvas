import { describe, expect, it } from 'vitest';
import { isPublicUrl, isRepository, PUBLISHED_VERSION, parsePublished, parseSource, screenSize } from './published.ts';

const frame = { id: 'f_one', path: '/', device: 'Laptop', x: 0, y: 0 };
const thread = {
  id: 't_one',
  anchor: { kind: 'screen', page: '/', offset: { x: 0.5, y: 0.5 } },
  resolved: false,
  askedClaude: { at: '2026-12-01T10:00:00Z', by: 'Ana' },
  createdAt: '2026-12-01T09:00:00Z',
  messages: [
    { id: 'm_one', author: { kind: 'person', name: 'Ana' }, body: 'Tighter?', createdAt: '2026-12-01T09:00:00Z' },
  ],
};
const published = (over: object = {}) => ({
  version: PUBLISHED_VERSION,
  title: ' Checkout ',
  publishedAt: '2026-12-01T12:00:00Z',
  board: { version: 2, frames: [frame], notes: [], connectors: [] },
  sources: { f_one: { kind: 'live', url: 'https://example.com/' } },
  threads: [thread],
  pins: [{ thread: 't_one', screen: 'f_one', x: 10, y: 20 }],
  issues: 'https://github.com/someone/site',
  ...over,
});

describe('parsePublished', () => {
  it('reads a board back', () => {
    const board = parsePublished(published());
    expect(board?.title).toBe('Checkout');
    expect(board?.sources.f_one).toEqual({ kind: 'live', url: 'https://example.com/' });
    expect(board?.pins).toEqual([{ thread: 't_one', screen: 'f_one', x: 10, y: 20 }]);
    expect(board?.issues).toBe('https://github.com/someone/site');
  });

  it('gives nothing for another version or a board with no screens', () => {
    expect(parsePublished(published({ version: 2 }))).toBeNull();
    expect(parsePublished(published({ board: { version: 2, frames: [] } }))).toBeNull();
    expect(parsePublished('board')).toBeNull();
  });

  it('shows a screen with no usable source as not published', () => {
    const board = parsePublished(published({ sources: { f_one: { kind: 'live', url: 'javascript:alert(1)' } } }));
    expect(board?.sources.f_one.kind).toBe('none');
    expect(parsePublished(published({ sources: null }))?.sources.f_one.kind).toBe('none');
  });

  it('drops a pin for a screen or thread that isn’t there', () => {
    const pins = [
      { thread: 't_one', screen: 'f_gone', x: 1, y: 1 },
      { thread: 't_gone', screen: 'f_one', x: 1, y: 1 },
      { thread: 't_one', screen: 'f_one', x: Number.NaN, y: 1 },
    ];
    expect(parsePublished(published({ pins }))?.pins).toEqual([]);
  });

  it('carries no asking of Claude, and each thread once', () => {
    const board = parsePublished(published({ threads: [thread, thread, { id: 'bad' }] }));
    expect(board?.threads).toHaveLength(1);
    expect(board?.threads[0]).not.toHaveProperty('askedClaude');
  });

  it('leaves out a repository that isn’t one on GitHub', () => {
    expect(parsePublished(published({ issues: 'https://evil.example/a/b' }))).not.toHaveProperty('issues');
  });
});

describe('parseSource', () => {
  it('takes only files where the publisher puts them', () => {
    expect(parseSource({ kind: 'draft', file: 'drafts/pricing.html' })).toEqual({
      kind: 'draft',
      file: 'drafts/pricing.html',
    });
    expect(parseSource({ kind: 'draft', file: '../secrets.html' })).toBeNull();
    expect(parseSource({ kind: 'draft', file: 'https://evil.example/x.html' })).toBeNull();
  });

  it('reads an image with its size and when it was taken', () => {
    const image = {
      kind: 'image',
      file: 'shots/f_one.png',
      capturedAt: '2026-12-01T12:00:00Z',
      width: 1280,
      height: 800,
    };
    expect(parseSource(image)).toEqual(image);
    expect(parseSource({ ...image, elements: 'shots/f_one.json' })).toEqual({ ...image, elements: 'shots/f_one.json' });
    expect(parseSource({ ...image, elements: '/etc/passwd' })).toEqual(image);
    expect(parseSource({ ...image, width: 0 })).toBeNull();
  });
});

it('reads a note on what a screen shows, on any kind, and drops one it can’t', () => {
  const live = { kind: 'live', url: 'https://example.com/' };
  const note = 'Shows the page without this variant’s edits.';
  expect(parseSource({ ...live, note })).toEqual({ ...live, note });
  expect(parseSource({ kind: 'none', why: 'Gone.', note })).toEqual({ kind: 'none', why: 'Gone.', note });
  for (const bad of [7, '', '   ', 'x'.repeat(301)]) expect(parseSource({ ...live, note: bad })).toEqual(live);
});

describe('addresses', () => {
  it('lets a screen frame a web page only', () => {
    expect(isPublicUrl('https://example.com/a')).toBe(true);
    expect(isPublicUrl('data:text/html,<p>hi')).toBe(false);
    expect(isPublicUrl('/relative')).toBe(false);
  });

  it('knows a GitHub repository', () => {
    expect(isRepository('https://github.com/a/b')).toBe(true);
    expect(isRepository('https://github.com/a/b/issues')).toBe(false);
  });
});

it('sizes a screen by its device, and its own height when set', () => {
  expect(screenSize(frame)).toEqual({ width: 1280, height: 800 });
  expect(screenSize({ ...frame, height: 2000 })).toEqual({ width: 1280, height: 2000 });
});
