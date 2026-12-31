import { describe, expect, it } from 'vitest';
import type { Board } from '../../src/model/board.ts';
import { parseBoard } from '../../src/model/boardParse.ts';
import { parsePublished } from '../../src/model/publishedBoard.ts';
import type { Thread } from '../../src/shared/comment.ts';
import { parseElementMap } from '../../src/shared/elementMap.ts';
import { type ElementSnapshot, STYLE_PROPS } from '../../src/shared/protocol.ts';
import { PUBLISHED_FILE } from '../../src/shared/published.ts';
import { assemble, boardTitle, publishedDocs, VARIANT_NOTE } from './assemble.ts';
import type { CaptureResult } from './capture.ts';
import type { Plan } from './sources.ts';

// Through parseBoard, as a publish reads it, so it has what a saved board has.
const board = parseBoard({
  version: 2,
  frames: [
    { id: 'f_live', path: '/', device: 'Laptop', x: 0, y: 0 },
    { id: 'f_draft', path: '/__canvas-draft/pricing', device: 'Mobile', x: 1400, y: 0, name: 'Pricing' },
    { id: 'f_shot', path: '/about', device: 'Laptop', x: 0, y: 1000, height: 1200 },
    { id: 'f_gone', path: '/gone', device: 'Laptop', x: 0, y: 2400 },
  ],
  notes: [{ id: 'n_one', x: 0, y: -300, runs: [{ text: 'Check the copy' }] }],
  connectors: [{ id: 'c_one', from: { item: 'n_one' }, to: { item: 'f_live' }, arrow: 'end', dash: false }],
}) as Board;

const message = { id: 'm_one', author: { kind: 'person', name: 'Ana' }, body: 'Hi', createdAt: '2026-12-01T09:00:00Z' };
const threads: Thread[] = [
  {
    id: 't_el',
    anchor: {
      kind: 'element',
      page: '/about',
      selector: 'h1',
      text: 'About',
      html: '<h1>About</h1>',
      offset: { x: 0, y: 0 },
    },
    resolved: false,
    createdAt: '2026-12-01T09:00:00Z',
    messages: [message] as Thread['messages'],
  },
  {
    id: 't_canvas',
    anchor: { kind: 'canvas', x: 10, y: 10 },
    resolved: true,
    createdAt: '2026-12-01T10:00:00Z',
    messages: [message] as Thread['messages'],
  },
];

const plans = new Map<string, Plan>([
  ['f_live', { kind: 'live', url: 'https://example.com/' }],
  ['f_draft', { kind: 'draft', slug: 'pricing', html: '<p>Pricing</p>' }],
  ['f_shot', { kind: 'capture', url: 'http://localhost:5173/about' }],
  ['f_gone', { kind: 'capture', url: 'http://localhost:5173/gone' }],
]);
const png = new Uint8Array([137, 80, 78, 71]);
const shots = new Map<string, CaptureResult>([
  [
    'f_shot',
    {
      ok: true,
      png,
      capturedAt: '2026-12-01T12:00:00Z',
      found: { t_el: { x: 10, y: 20, width: 100, height: 30 } },
      hidden: [],
      covered: 0,
      fields: 0,
    },
  ],
  ['f_gone', { ok: false, why: 'net::ERR_CONNECTION_REFUSED' }],
]);

const input = {
  title: ' Site ',
  publishedAt: '2026-12-01T12:00:01Z',
  board,
  threads,
  plans,
  shots,
  issues: 'https://github.com/someone/site',
};

describe('assemble', () => {
  const { board: published, files } = assemble(input);

  it('reads back through parsePublished unchanged', () => {
    const text = files.get(PUBLISHED_FILE) as string;
    expect(parsePublished(JSON.parse(text))).toEqual(published);
  });

  it('gives each screen its source', () => {
    expect(published.sources).toEqual({
      f_live: { kind: 'live', url: 'https://example.com/' },
      f_draft: { kind: 'draft', file: 'drafts/pricing.html' },
      f_shot: {
        kind: 'image',
        file: 'shots/f_shot.png',
        capturedAt: '2026-12-01T12:00:00Z',
        width: 1280,
        height: 1200,
      },
      f_gone: {
        kind: 'none',
        why: 'No picture could be taken of /gone from the dev server: net::ERR_CONNECTION_REFUSED',
      },
    });
  });

  it('writes the draft and the picture beside the board', () => {
    expect([...files.keys()].sort()).toEqual([PUBLISHED_FILE, 'drafts/pricing.html', 'shots/f_shot.png'].sort());
    expect(files.get('shots/f_shot.png')).toBe(png);
    expect(files.get('drafts/pricing.html')).toContain('Content-Security-Policy');
  });

  it('pins an element found in its picture', () => {
    expect(published.pins).toEqual([{ thread: 't_el', screen: 'f_shot', x: 10, y: 20 }]);
  });

  it('keeps a reason within what the board reads back', () => {
    const long = assemble({ ...input, plans: new Map([['f_live', { kind: 'none', why: 'x'.repeat(900) }]]) });
    const text = long.files.get(PUBLISHED_FILE) as string;
    expect(parsePublished(JSON.parse(text))).toEqual(long.board);
  });
});

it('writes what was on a picture beside it, and names it in the source', () => {
  const button: ElementSnapshot = {
    id: 'e1',
    tag: 'button',
    selector: 'button',
    classes: '',
    text: 'Go',
    html: '<button>Go</button>',
    page: '/about',
    styles: Object.fromEntries(STYLE_PROPS.map((p) => [p, '0px'])) as ElementSnapshot['styles'],
    display: 'block',
    rect: { x: 1, y: 2, width: 3, height: 4 },
    ancestors: ['body'],
    overridden: [],
    similar: 1,
  };
  const shot = shots.get('f_shot') as CaptureResult & { ok: true };
  const { board: published, files } = assemble({
    ...input,
    shots: new Map([['f_shot', { ...shot, elements: [button] }]]),
  });
  expect(published.sources.f_shot).toMatchObject({ kind: 'image', elements: 'shots/f_shot.json' });
  expect(parsePublished(JSON.parse(files.get(PUBLISHED_FILE) as string))).toEqual(published);
  expect(parseElementMap(JSON.parse(files.get('shots/f_shot.json') as string))).toEqual([button]);
});

it('titles a board, trimmed and never empty', () => {
  expect(boardTitle('  ')).toBe('Board');
  expect(boardTitle('x'.repeat(300))).toHaveLength(200);
});

describe('what never goes into the public board.json', () => {
  it('carries no asking of Claude', () => {
    const asked: Thread = { ...threads[0], askedClaude: { at: '2026-12-01T10:00:00Z', by: 'Ana' } };
    const { board: published, files } = assemble({ ...input, threads: [asked, threads[1]] });
    expect(published.threads[0]).not.toHaveProperty('askedClaude');
    expect(files.get(PUBLISHED_FILE)).not.toContain('askedClaude');
  });

  it('names no dev server, and no password, when a picture of one fails', () => {
    const target = 'http://ana:s3cret@localhost:5173';
    const failed = assemble({
      ...input,
      plans: new Map<string, Plan>([['f_gone', { kind: 'capture', url: `${target}/gone` }]]),
      shots: new Map([['f_gone', { ok: false, why: `page.goto: net::ERR_CONNECTION_REFUSED at ${target}/gone` }]]),
    });
    const text = failed.files.get(PUBLISHED_FILE) as string;
    expect(text).not.toContain('s3cret');
    expect(text).not.toContain('localhost');
    expect(failed.board.sources.f_gone).toEqual({
      kind: 'none',
      why: 'No picture could be taken of /gone from the dev server: page.goto: net::ERR_CONNECTION_REFUSED at (an address)',
    });
  });

  it('names a public site without a password when a picture of it fails', () => {
    const failed = assemble({
      ...input,
      plans: new Map<string, Plan>([['f_gone', { kind: 'capture', url: 'https://example.com/gone', site: true }]]),
      shots: new Map([['f_gone', { ok: false, why: 'Timeout at https://a:b@example.com/gone' }]]),
    });
    expect(failed.board.sources.f_gone).toEqual({
      kind: 'none',
      why: 'No picture could be taken of https://example.com/gone: Timeout at (an address)',
    });
  });
});

it('says on a variant that it shows the page without its edits', () => {
  const withVariant = parseBoard({
    version: 2,
    frames: [
      { id: 'f_shot', path: '/about', device: 'Laptop', x: 0, y: 0 },
      { id: 'f_var', path: '/about', device: 'Laptop', x: 1400, y: 0, variant: { name: 'Variant A', of: 'f_shot' } },
    ],
    notes: [],
    connectors: [],
  }) as Board;
  const { board: published, files } = assemble({
    ...input,
    board: withVariant,
    plans: new Map<string, Plan>([
      ['f_shot', { kind: 'live', url: 'https://example.com/about' }],
      ['f_var', { kind: 'live', url: 'https://example.com/about' }],
    ]),
  });
  expect(published.board.frames.map((f) => f.id)).toEqual(['f_shot', 'f_var']);
  expect(published.sources.f_shot).not.toHaveProperty('note');
  expect(published.sources.f_var).toEqual({
    kind: 'live',
    url: 'https://example.com/about',
    note: VARIANT_NOTE,
  });
  expect(parsePublished(JSON.parse(files.get(PUBLISHED_FILE) as string))).toEqual(published);
});

describe('documents', () => {
  const withCards = parseBoard({
    version: 2,
    frames: [{ id: 'f_live', path: '/', device: 'Laptop', x: 0, y: 0 }],
    notes: [],
    docs: [
      { id: 'd_brief', x: 0, y: 900, slug: 'brief', width: 360, hiddenFromAI: true },
      { id: 'd_gone', x: 400, y: 900, slug: 'gone', width: 360 },
    ],
    connectors: [{ id: 'c_doc', from: { item: 'd_brief' }, to: { item: 'f_live' }, arrow: 'end', dash: false }],
  }) as Board;
  const texts = new Map([
    ['brief', '---\ntitle: Brief\nabout: /\nowner: ana@example.test\n---\n\n# Why\n\nBecause.'],
    ['private', 'No card, so never published.'],
  ]);

  it('publishes the documents with cards, hidden from Claude or not, and no other', () => {
    expect(publishedDocs(withCards, texts)).toEqual({
      brief: { title: 'Brief', about: ['/'], text: '---\ntitle: Brief\nabout: /\n---\n\n# Why\n\nBecause.' },
    });
  });

  it('writes them into board.json, which reads back the same', () => {
    const { board: published, files } = assemble({
      ...input,
      board: withCards,
      plans: new Map([['f_live', { kind: 'live', url: 'https://example.com/' }]]),
      shots: new Map(),
      docs: texts,
    });
    const text = files.get(PUBLISHED_FILE) as string;
    expect(text).not.toContain('never published');
    const read = parsePublished(JSON.parse(text));
    expect(read).toEqual(published);
    expect(read?.board.docs?.map((d) => d.slug)).toEqual(['brief', 'gone']);
    expect(read?.board.connectors).toHaveLength(1);
  });

  it('gives a board with no documents none', () => {
    expect(assemble(input).board.docs).toEqual({});
  });

  it('writes the app’s files its drafts link beside the board, where the drafts point', () => {
    const css = new Uint8Array([4, 5]);
    const { files } = assemble({
      ...input,
      plans: new Map(),
      shots: new Map(),
      appFiles: new Map([['app/0123456789abcdef.css', css]]),
    });
    expect(files.get('app/0123456789abcdef.css')).toBe(css);
  });

  it('writes the images its documents show beside the board, named in its data, which reads back the same', () => {
    const png = new Uint8Array([1, 2, 3]);
    const images = {
      files: new Map([['images/0123456789abcdef.png', png]]),
      map: { 'docs/a.png': 'images/0123456789abcdef.png' },
      notices: [],
    };
    const { board: published, files } = assemble({
      ...input,
      board: withCards,
      plans: new Map([['f_live', { kind: 'live', url: 'https://example.com/' }]]),
      shots: new Map(),
      docs: texts,
      images,
    });
    expect(files.get('images/0123456789abcdef.png')).toBe(png);
    expect(published.images).toEqual({ 'docs/a.png': 'images/0123456789abcdef.png' });
    expect(parsePublished(JSON.parse(files.get(PUBLISHED_FILE) as string))?.images).toEqual(published.images);
  });
});
