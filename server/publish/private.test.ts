import { expect, it } from 'vitest';
import type { Board } from '../../src/model/board.ts';
import type { Thread } from '../../src/shared/comment.ts';
import type { ElementSnapshot } from '../../src/shared/protocol.ts';
import { onSavedPage } from '../issues/savedPages.ts';
import { assemble } from './assemble.ts';
import type { CaptureResult } from './capture.ts';
import { describePrivate } from './private.ts';
import type { Plan } from './sources.ts';

const SAID = /jane|okafor|t0k3n|4111/i;

const frame = (id: string, path: string) => ({ id, path, device: 'Mobile', x: 0, y: 0 });
const thread = (id: string, anchor: Thread['anchor']): Thread => ({
  id,
  anchor,
  resolved: false,
  createdAt: '2026-12-01T10:00:00Z',
  messages: [{ id: 'm', author: { kind: 'person', name: 'A' }, body: 'Hm', createdAt: '2026-12-01T10:00:00Z' }],
});
const offset = { x: 0.5, y: 0.5 };
const PAGE = '/orders?customer=jane&page=2';
const LIVE = '/live?view=list&token=T0K3N';
const board: Board = {
  frames: [frame('shot', PAGE), frame('live', LIVE), frame('draft', '/__canvas-draft/home')],
  notes: [],
  connectors: [
    {
      id: 'c',
      from: {
        item: 'shot',
        element: { page: PAGE, selector: '#jane', text: 'Jane Okafor', html: '<h2 id="jane">Jane Okafor</h2>' },
      },
      to: { item: 'live' },
      arrow: 'end',
      dash: false,
    },
  ],
};
const threads = [
  thread('field', {
    kind: 'element',
    page: PAGE,
    selector: 'textarea',
    text: 'Dear Jane',
    html: '<textarea class="t" name="jane">Dear Jane</textarea>',
    offset,
  }),
  thread('marked', {
    kind: 'element',
    page: PAGE,
    selector: '#jane-card',
    text: 'Jane Okafor',
    html: '<p id="jane-card" class="ph-no-capture">Jane Okafor</p>',
    offset,
  }),
  thread('open', {
    kind: 'element',
    page: PAGE,
    selector: '#buy',
    text: 'Buy',
    html: '<button id="buy" class="btn" data-user="jane">Buy</button>',
    offset,
  }),
  thread('spot', { kind: 'screen', page: LIVE, offset }),
];
const plans = new Map<string, Plan>([
  ['shot', { kind: 'capture', url: `http://localhost:5173${PAGE}` }],
  ['live', { kind: 'live', url: `https://example.com${LIVE}` }],
  [
    'draft',
    {
      kind: 'draft',
      slug: 'home',
      html: '<h1>Home</h1><p data-canvas-private id="jane">Jane</p><p class="who">Okafor</p>',
    },
  ],
]);
const shots = new Map<string, CaptureResult>([
  [
    'shot',
    {
      ok: true,
      png: new Uint8Array([1]),
      capturedAt: '2026-12-01T12:00:00Z',
      found: {},
      hidden: ['c:from'],
      covered: 3,
      elements: [
        { tag: 'p', page: PAGE, styles: {}, text: '', html: '<p data-canvas-masked>' } as unknown as ElementSnapshot,
      ],
    },
  ],
]);
const made = assemble({
  title: 'T',
  publishedAt: '2026-12-01T12:00:01Z',
  board,
  threads,
  plans,
  shots,
  leaveOut: ['.who'],
});

it('publishes nothing that was marked, typed, or given to an address', () => {
  for (const [name, body] of made.files) if (typeof body === 'string') expect(body, name).not.toMatch(SAID);
  const { board: b, threads: t } = made.board;
  expect(b.frames.map((f) => f.path)).toEqual([
    '/orders?customer=&page=',
    '/live?view=list&token=',
    '/__canvas-draft/home',
  ]);
  expect(t.map((x) => ('page' in x.anchor ? x.anchor.page : ''))).toEqual([
    ...Array(3).fill('/orders?customer=&page='),
    '/live?view=list&token=',
  ]);
  expect(t[1].anchor).toMatchObject({ selector: 'p', text: '', html: '<p data-canvas-masked>' });
  // What isn't marked is still found, and still said.
  expect(t[2].anchor).toMatchObject({ selector: '#buy', text: 'Buy', html: '<button class="btn">' });
  expect(b.connectors[0].from).toMatchObject({ element: { selector: 'h2', text: '', html: '<h2>' } });
});

it('says what it left out, and nothing where it left out nothing', () => {
  expect(made.left).toEqual({ addresses: 2, elements: 2, inDrafts: 2, covered: 3 });
  expect(describePrivate(made.left)).toMatch(
    /3 parts of pictures[\s\S]*2 parts of drafts[\s\S]*2 comments[\s\S]*2 page addresses/,
  );
  expect(describePrivate({ addresses: 0, elements: 0, inDrafts: 0, covered: 0 })).toBe('');
});

it('puts a comment that comes back on the page the saved board has', () => {
  const back = (page: string) => onSavedPage(thread('x', { kind: 'screen', page, offset }), [PAGE, LIVE]).anchor;
  expect(back('/orders?customer=&page=')).toMatchObject({ page: PAGE });
  expect(back('/live?view=list&token=')).toMatchObject({ page: LIVE });
  expect(back('/other')).toMatchObject({ page: '/other' });
});
