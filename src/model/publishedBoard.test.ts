import { describe, expect, it } from 'vitest';
import { MAX_DOC, MAX_DOCS } from '../shared/docs.ts';
import {
  isPublicUrl,
  isRepository,
  MAX_PUBLISHED_DOCS_TEXT,
  PUBLISHED_VERSION,
  parsePublishedDoc,
  parseSource,
} from '../shared/published.ts';
import { parsePublished, screenSize } from './publishedBoard.ts';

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
  it("keeps the boxes of lines' ends on elements, and only where the board says such an end is", () => {
    const element = { page: '/', selector: 'button', text: 'Go', html: '<button>Go</button>' };
    const board = {
      version: 2,
      frames: [frame, { ...frame, id: 'f_two' }],
      notes: [],
      connectors: [{ id: 'c_one', from: { item: 'f_one', element }, to: { item: 'f_two' }, arrow: 'end', dash: false }],
    };
    const box = { line: 'c_one', which: 'from', screen: 'f_one', x: 40, y: 300, width: 120, height: 36 };
    const ends = [
      box,
      { ...box, which: 'to', screen: 'f_two' },
      { ...box, screen: 'f_two' },
      { ...box, line: 'c_gone' },
      { ...box, width: 0 },
      { ...box, x: Number.NaN },
      'junk',
    ];
    expect(parsePublished(published({ board, ends }))?.ends).toEqual([box]);
    expect(parsePublished(published())?.ends).toEqual([]);
  });

  it('reads a board back', () => {
    const board = parsePublished(published());
    expect(board?.title).toBe('Checkout');
    expect(board?.sources.f_one).toEqual({ kind: 'live', url: 'https://example.com/' });
    expect(board?.pins).toEqual([{ thread: 't_one', screen: 'f_one', x: 10, y: 20 }]);
    expect(board?.issues).toBe('https://github.com/someone/site');
  });

  it('reads a board whose screens are in a set of sizes, which the viewer has no use for', () => {
    const set = [
      { ...frame, sizeSet: 's_one' },
      { ...frame, id: 'f_two', device: 'Mobile', x: 1400, sizeSet: 's_one' },
    ];
    const board = parsePublished(published({ board: { version: 2, frames: set, notes: [], connectors: [] } }));
    expect(board?.board.frames.map((f) => f.id)).toEqual(['f_one', 'f_two']);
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

describe('documents', () => {
  const card = (id: string, slug: string, x = 0) => ({ id, x, y: 900, slug, width: 360 });
  const withDocs = (cards: object[], docs: unknown) =>
    published({ board: { version: 2, frames: [frame], notes: [], docs: cards, connectors: [] }, docs });
  const brief = '---\ntitle: The brief\nabout: /, /pricing\n---\n\n# Ignored heading\n\nWhy we build it.';

  it('reads a document with a card, its title and pages worked out from its text', () => {
    const board = parsePublished(
      withDocs([card('d_one', 'brief')], { brief: { title: 'Forged', about: ['/evil'], text: brief } }),
    );
    expect(board?.docs).toEqual({ brief: { title: 'The brief', about: ['/', '/pricing'], text: brief } });
  });

  it('keeps a card whose document is missing, with no document for it', () => {
    const board = parsePublished(withDocs([card('d_one', 'brief')], {}));
    expect(board?.board.docs).toHaveLength(1);
    expect(board?.docs).toEqual({});
  });

  it('reads an older board, with no documents, as having none', () => {
    expect(parsePublished(published())?.docs).toEqual({});
    expect(parsePublished(withDocs([card('d_one', 'brief')], 'brief'))?.docs).toEqual({});
  });

  it('keeps the images a document may show, and none a board published before images has', () => {
    const images = { 'docs/a.png': 'images/0123456789abcdef.png', 'docs/b.png': 'https://evil.example/b.png' };
    expect(parsePublished(published({ images }))?.images).toEqual({ 'docs/a.png': 'images/0123456789abcdef.png' });
    expect(parsePublished(published())?.images).toEqual({});
  });

  it('takes no document without a card, under a forged slug, or from the prototype', () => {
    const docs = JSON.parse(
      '{"other": {"text": "private"}, "../x": {"text": "x"}, "__proto__": {"text": "p"}, "brief": {"text": "# Hi"}}',
    );
    const board = parsePublished(withDocs([card('d_one', 'brief'), card('d_two', '__proto__')], docs));
    expect(Object.keys(board?.docs ?? {})).toEqual(['brief']);
    expect(board?.docs.brief.title).toBe('Hi');
  });

  it('drops a document that isn’t text or is too long', () => {
    const cards = [card('d_one', 'a'), card('d_two', 'b'), card('d_three', 'c')];
    const docs = { a: { text: 7 }, b: { text: 'x'.repeat(MAX_DOC + 1) }, c: { text: 'x'.repeat(MAX_DOC) } };
    expect(Object.keys(parsePublished(withDocs(cards, docs))?.docs ?? {})).toEqual(['c']);
  });

  it('stops at the total of text one board may carry, and at as many documents as a project has', () => {
    const many = Array.from({ length: MAX_DOCS + 5 }, (_, i) => `doc-${i}`);
    const cards = many.map((slug, i) => card(`d_${i}`, slug, i * 400));
    const big = Object.fromEntries(many.map((slug) => [slug, { text: 'x'.repeat(MAX_DOC) }]));
    const board = parsePublished(withDocs(cards, big));
    expect(Object.keys(board?.docs ?? {})).toHaveLength(MAX_PUBLISHED_DOCS_TEXT / MAX_DOC);
    const small = Object.fromEntries(many.map((slug) => [slug, { text: 'x' }]));
    expect(Object.keys(parsePublished(withDocs(cards, small))?.docs ?? {}).length).toBeLessThanOrEqual(MAX_DOCS);
  });

  it('reads one document on its own', () => {
    expect(parsePublishedDoc('notes', { text: 'Plain words.' })).toEqual({
      title: 'notes',
      about: [],
      text: 'Plain words.',
    });
    expect(parsePublishedDoc('notes', null)).toBeNull();
  });
});
