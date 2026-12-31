import { describe, expect, it } from 'vitest';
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
    leftOut: ['.who'],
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
    leftOut: ['.who'],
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
      found: { field: {}, marked: {}, open: {} } as never,
      hidden: ['c:from'],
      covered: 3,
      fields: 1,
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
  expect(made.left).toEqual({ addresses: 2, elements: 2, inDrafts: 2, covered: 3, fields: 1 });
  expect(describePrivate(made.left)).toMatch(
    /3 parts of pictures[\s\S]*1 field of pictures[\s\S]*2 parts of drafts[\s\S]*2 comments[\s\S]*2 page addresses/,
  );
  expect(describePrivate({ addresses: 0, elements: 0, inDrafts: 0, covered: 0, fields: 0 })).toBe('');
});

const at = (...paths: string[]) => paths.map((path, i) => ({ id: `s${i}`, path }));

it('puts a comment that comes back on the screen it was left on, of two that differ only in a value', () => {
  const screens = at('/orders?status=open', '/orders?status=closed', '/moved?to=here');
  const back = (screen: string | undefined, page: string) =>
    onSavedPage(thread('x', { kind: 'screen', page, offset }), screens, screen).anchor;
  expect(back('s1', '/orders?status=')).toMatchObject({ page: '/orders?status=closed' });
  expect(back('s0', '/orders?status=')).toMatchObject({ page: '/orders?status=open' });
  // A screen that has gone, or shows another page now, says nothing.
  expect(back('gone', '/orders?status=')).toMatchObject({ page: '/orders?status=open' });
  expect(back('s2', '/orders?status=')).toMatchObject({ page: '/orders?status=open' });
});

it('puts a comment that comes back on the page the saved board has', () => {
  const back = (page: string) => onSavedPage(thread('x', { kind: 'screen', page, offset }), at(PAGE, LIVE)).anchor;
  expect(back('/orders?customer=&page=')).toMatchObject({ page: PAGE });
  expect(back('/live?view=list&token=')).toMatchObject({ page: LIVE });
  expect(back('/other')).toMatchObject({ page: '/other' });
});

describe('a comment on something only the project names', () => {
  const said = (id: string, screen: string, page: string, leftOut?: string[]) =>
    [
      id,
      thread(id, {
        kind: 'element',
        page,
        selector: 'section#zq > p.zq-1:nth-of-type(2)',
        text: 'zq8',
        html: '<p class="zq-1" data-pii>zq8</p>',
        ...(leftOut && { leftOut }),
        offset,
      }),
      screen,
    ] as const;
  const three = [
    said('gone', 'shot', PAGE),
    said('onLive', 'live', LIVE),
    said('onDraft', 'draft', board.frames[2].path),
  ];
  const publish = (leaveOut: string[], found: string[] = [], on = three, hidden: string[] = []) =>
    assemble({
      title: 'T',
      publishedAt: '2026-12-01T12:00:01Z',
      board: { ...board, connectors: [] },
      threads: on.map(([, t]) => t),
      plans,
      shots: new Map([
        ['shot', { ...shots.get('shot'), hidden, found: Object.fromEntries(found.map((f) => [f, {}])) } as never],
      ]),
      leaveOut,
    });

  it('says nothing of what was recorded before the project named what it does, wherever it is', () => {
    const anchors = publish(['[data-pii]']).board.threads.map((t) => t.anchor);
    expect(JSON.stringify(anchors)).not.toMatch(/zq/);
    expect(anchors[0]).toMatchObject({ selector: 'section > p:nth-of-type(2)', text: '', html: '<p>' });
    expect(publish(['[data-pii]']).left.elements).toBe(3);
    // A picture finds an element by its place, which another may have taken since.
    expect(JSON.stringify(publish(['.other'], ['gone']).board.threads)).not.toMatch(/zq/);
  });

  it('says what was recorded with all of that left out, and nothing of the list, unless a picture shows it is private', () => {
    const known = [said('gone', 'shot', PAGE, ['.other', '.more']), said('onLive', 'live', LIVE, ['.other'])];
    const { threads: t } = publish(['.other'], [], known).board;
    expect(t.map((x) => x.anchor)).toMatchObject([{ text: 'zq8' }, { text: 'zq8' }]);
    expect(JSON.stringify(t)).not.toMatch(/leftOut|other/);
    expect(publish(['.other', '.new'], [], known).left.elements).toBe(2);
    expect(publish(['.other'], ['gone'], known, ['gone']).board.threads[0].anchor).toMatchObject({ text: '' });
  });

  it('is published as it was where the project names nothing', () => {
    expect(publish([]).board.threads.map((t) => t.anchor)).toMatchObject(three.map(() => ({ text: 'zq8' })));
  });
});

describe('a comment or a line on something in a recorder’s mark, recorded before the canvas left it out', () => {
  const element = (page: string, selector: string, html: string) => ({ page, selector, text: 'zq8', html });
  const gone = element('/gone', 'main > div.ph-no-capture > b.k', '<b class="k">zq8</b>');
  const moved = element(PAGE, 'main > div#zq.sentry-mask > i', '<i>zq8</i>');
  const bare = element(PAGE, 'main > p.fs-mask', '');
  const made = assemble({
    title: 'T',
    publishedAt: '2026-12-01T12:00:01Z',
    board: {
      ...board,
      connectors: [
        {
          id: 'l',
          from: { item: 'shot', element: moved },
          to: { item: 'shot', element: bare },
          arrow: 'end',
          dash: false,
        },
      ],
    },
    threads: [gone, moved, bare].map((el, i) => thread(`t${i}`, { kind: 'element', ...el, offset })),
    plans,
    // No picture finds any of them, and the project names nothing itself.
    shots,
    leaveOut: [],
  });

  it('says nothing of it, wherever it is, and counts it', () => {
    expect(JSON.stringify(made.board.threads)).not.toMatch(/zq/);
    expect(JSON.stringify(made.board.board.connectors)).not.toMatch(/zq/);
    for (const [name, body] of made.files) if (typeof body === 'string') expect(body, name).not.toMatch(/zq/);
    expect(made.board.threads[0].anchor).toMatchObject({ selector: 'main > div > b', text: '' });
    expect(made.left.elements).toBe(5);
  });
});
