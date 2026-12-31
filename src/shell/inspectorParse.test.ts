import { describe, expect, it } from 'vitest';
import { MAX_TREE_NAME, MAX_TREE_ROWS } from '../shared/elementTree.ts';
import { type ElementSnapshot, STYLE_PROPS, type StyleProp } from '../shared/protocol.ts';
import { ELEMENT_TEXT_LIMIT } from '../shared/text.ts';
import { parseInspectorMessage as parse } from './inspectorParse.ts';

const element: ElementSnapshot = {
  id: 'e1',
  tag: 'div',
  selector: 'div.card',
  classes: 'card',
  text: 'Hello',
  html: '<div class="card">Hello</div>',
  page: '/',
  styles: Object.fromEntries(STYLE_PROPS.map((p) => [p, '1px'])) as Record<StyleProp, string>,
  display: 'block',
  rect: { x: 0, y: 0, width: 10, height: 10 },
  ancestors: ['body'],
  overridden: ['gap'],
  similar: 1,
};

describe('parseInspectorMessage', () => {
  it.each([
    [{ type: 'hello' }],
    [{ type: 'ready', url: 'http://localhost:1/a?b#c', title: 'A' }],
    [{ type: 'selected', element }],
    [{ type: 'selected', element, again: true }],
    [{ type: 'described', requestId: 'r', element: null }],
    [{ type: 'draft-text', path: [0, 2], text: 'a', html: 'b' }],
    [{ type: 'text-editing', active: true }],
    [{ type: 'wheel', wheel: { dx: 1, dy: 0, zoom: false }, x: 1, y: 2 }],
    [{ type: 'shortcut', action: 'undo' }],
    [{ type: 'measured', requestId: 'r', found: false, styles: {}, wanted: {} }],
    [{ type: 'measured', requestId: 'r', found: true, styles: { gap: '1px' }, wanted: { gap: { computed: '1px' } } }],
    [{ type: 'pin-rects', rects: { t1: null, t2: { rect: element.rect, moved: true } } }],
    [{ type: 'motion-held', held: true }],
    [{ type: 'page-snapshot', url: 'http://localhost:1/a', html: '<p>a</p>', scrollY: 0 }],
    [{ type: 'page-snapshot', url: 'http://localhost:1/a', html: '<p>a</p>', scrollY: 0, status: 401 }],
    [{ type: 'page-snapshot', url: 'http://localhost:1/a', html: '<p>a</p>', scrollY: 0, status: null }],
  ])('takes %j', (msg) => {
    expect(parse({ ...msg, channel: 'canvas' })).toEqual({ ...msg, channel: 'canvas' });
  });

  it.each([
    ['not an object', 'selected'],
    ['null', null],
    ['an unknown type', { type: 'nonsense' }],
    ['a type off the prototype', { type: 'constructor' }],
    ['a selection with no element', { type: 'selected' }],
    ['a selection with an empty element', { type: 'selected', element: {} }],
    ['a selection measured again that says so in a string', { type: 'selected', element, again: 'yes' }],
    ['an element missing its styles', { type: 'selected', element: { ...element, styles: {} } }],
    ['an element whose rect is not numbers', { type: 'selected', element: { ...element, rect: { x: 'a' } } }],
    ['an element with an unknown override', { type: 'selected', element: { ...element, overridden: ['zoom'] } }],
    ['a URL that does not parse', { type: 'ready', url: 'not a url', title: 'A' }],
    ['a height of NaN', { type: 'page-height', height: Number.NaN, viewport: 1 }],
    ['a typing state that is not a boolean', { type: 'text-editing', active: 'yes' }],
    ['a negative path', { type: 'draft-text', path: [-1], text: 'a', html: 'b' }],
    ['an unknown shortcut', { type: 'shortcut', action: 'format-disk' }],
    ['a shortcut named for the prototype', { type: 'shortcut', action: 'toString' }],
    ['ids that are not a list', { type: 'detached', ids: 'a' }],
    [
      'a measurement of an unknown prop',
      { type: 'measured', requestId: 'r', found: true, styles: { zoom: '1' }, wanted: {} },
    ],
    ['pins that are not rects', { type: 'pin-rects', rects: { t1: { rect: 1, moved: true } } }],
    ['held that is not a yes or no', { type: 'motion-held', held: 'yes' }],
    [
      'a snapshot whose status is no HTTP status',
      { type: 'page-snapshot', url: 'http://localhost:1/a', html: '<p>a</p>', scrollY: 0, status: 1e9 },
    ],
    [
      'a snapshot whose status is a string',
      { type: 'page-snapshot', url: 'http://localhost:1/a', html: '<p>a</p>', scrollY: 0, status: '200' },
    ],
  ])('drops %s', (_why, msg) => {
    expect(parse(msg)).toBeNull();
  });
});

describe('tokens-read', () => {
  const read = (tokens: unknown) => parse({ type: 'tokens-read', requestId: 't1', tokens });

  it('takes tokens with a value and, where the page could read it, the declaration’s text', () => {
    const tokens = [
      { name: '--a', value: '#3b82f6', declared: 'var(--blue)' },
      { name: '--b', value: '4px' },
    ];
    expect(read(tokens)).toEqual({ type: 'tokens-read', requestId: 't1', tokens });
  });

  it('takes the theme declarations of a token, each with its selector, its text and whether the root matches it', () => {
    const tokens = [{ name: '--a', value: '#fff', themes: [{ selector: '.dark', declared: '#000', applies: true }] }];
    expect(read(tokens)).toEqual({ type: 'tokens-read', requestId: 't1', tokens });
  });

  it.each([
    ['a selector that could end a rule', { selector: '.a { x: y }', declared: '1', applies: true }],
    ['a text an edit could not carry', { selector: '.dark', declared: 'url(x)', applies: true }],
    ['no applies', { selector: '.dark', declared: '1' }],
  ])('drops a theme with %s', (_why, theme) => {
    expect(read([{ name: '--a', value: '1', themes: [theme] }])).toBeNull();
  });

  it('takes what a token is declared as under a media condition, as a token’s value and nothing else', () => {
    const token = { name: '--a', value: '1px', media: ['print'], mediaValues: [{ media: 'print', declared: '2px' }] };
    expect(read([token])).not.toBeNull();
    const bad = [
      '2px',
      [{ media: 'print' }],
      [{ media: 'print', declared: '2px; } a { b: c' }],
      [{ media: 'print', declared: 'url(https://elsewhere.example/x)' }],
      [{ media: '.a { x: y }', declared: '2px' }],
      Array.from({ length: 5 }, () => ({ media: 'print', declared: '2px' })),
    ];
    for (const mediaValues of bad) expect(read([{ ...token, mediaValues }]), JSON.stringify(mediaValues)).toBeNull();
  });

  it('takes the media conditions a token is declared again under, as safe text only', () => {
    const tokens = [{ name: '--a', value: '1px', media: ['(min-width: 5000px)', 'print'] }];
    expect(read(tokens)).toEqual({ type: 'tokens-read', requestId: 't1', tokens });
    for (const media of ['print', [''], ['.a { x: y }'], [4], Array.from({ length: 5 }, () => 'print')]) {
      expect(read([{ name: '--a', value: '1px', media }]), JSON.stringify(media)).toBeNull();
    }
  });

  it('takes how many tokens were left out, and no other count', () => {
    const tokens = [{ name: '--a', value: '1' }];
    expect(parse({ type: 'tokens-read', requestId: 't1', tokens, omitted: 12 })).toMatchObject({ omitted: 12 });
    for (const omitted of [-1, 1.5, '3', null]) {
      expect(parse({ type: 'tokens-read', requestId: 't1', tokens, omitted })).toBeNull();
    }
  });

  it.each([
    ['a name that is no custom property', [{ name: 'a', value: '1' }]],
    ['a value an edit could not carry', [{ name: '--a', value: 'url(x)' }]],
    ['a value with a bracket left open', [{ name: '--a', value: 'calc(1px' }]],
    ['a declared text an edit could not carry', [{ name: '--a', value: '1', declared: 'red; x: y' }]],
    ['too many', Array.from({ length: 501 }, (_, i) => ({ name: `--t${i}`, value: '1' }))],
  ])('drops %s', (_why, tokens) => {
    expect(read(tokens)).toBeNull();
  });
});

describe('an element’s shown text', () => {
  const messages = (shown: unknown) => [
    { type: 'selected', element: { ...element, shown } },
    { type: 'candidates', requestId: 'r', elements: [{ ...element, shown }] },
  ];

  it('is kept', () => {
    for (const msg of messages('Hel lo')) expect(parse(structuredClone(msg))).toEqual(msg);
  });

  it.each([
    ['not a string', 7],
    ['longer than a text', 'a'.repeat(ELEMENT_TEXT_LIMIT + 1)],
  ])('is dropped, and the message taken, when it is %s', (_, shown) => {
    const [selected, candidates] = messages(shown);
    expect(parse(selected)).toEqual({ type: 'selected', element });
    expect(parse(candidates)).toEqual({ type: 'candidates', requestId: 'r', elements: [element] });
  });
});

describe('parseInspectorMessage, the element tree', () => {
  const row = { id: 'e1', depth: 0, kind: 'box', name: 'div.card', open: null };
  const read = (answer: unknown) => ({ type: 'tree-read', requestId: 't1', answer });

  it('takes a tree answer, and word that the tree changed', () => {
    for (const msg of [read({ rows: [row], omitted: 0 }), { type: 'tree-changed' }]) expect(parse(msg)).toEqual(msg);
  });

  it('refuses a tree answer that breaks a limit', () => {
    for (const answer of [
      { rows: Array.from({ length: MAX_TREE_ROWS + 1 }, () => row), omitted: 0 },
      { rows: [{ ...row, name: 'x'.repeat(MAX_TREE_NAME + 1) }], omitted: 0 },
      { rows: [{ ...row, kind: 'script' }], omitted: 0 },
      { rows: [], omitted: -1 },
      undefined,
    ])
      expect(parse(read(answer))).toBeNull();
    expect(parse({ type: 'tree-read', answer: { rows: [], omitted: 0 } })).toBeNull();
  });
});

describe('what a page says it has alike', () => {
  const styles = Object.fromEntries(STYLE_PROPS.map((p) => [p, '1px']));
  const rect = { x: 0, y: 0, width: 1, height: 1 };
  const read = { selector: 'p', at: '1/0 p', page: '/', rect, styles, parts: [] };
  const says = (matches: unknown, more: object = {}) =>
    parse({ type: 'matches-read', requestId: 'm1', matches, ...more });

  it('is taken with those that are gone in their places, and held to its limits', () => {
    expect(says([read, null], { count: 80 })).toMatchObject({ matches: [read, null], count: 80 });
    expect(says(Array(51).fill(read))).toBeNull();
    expect(says([{ ...read, source: '../up.tsx:1:1' }])).toBeNull();
    expect(says([read], { count: 1e9 })).toBeNull();
  });
});

describe('a selection’s corner tokens', () => {
  const selected = (cornerTokens: unknown) => parse({ type: 'selected', element: { ...element, cornerTokens } });

  it('takes tokens by corner', () => {
    expect(selected({ 'border-top-left-radius': '--a', 'border-bottom-left-radius': '--b' })).not.toBeNull();
  });

  it.each([
    ['an unknown key', { 'border-radius': '--a' }],
    ['a bad token name', { 'border-top-left-radius': 'a; color: red' }],
  ])('refuses %s', (_why, cornerTokens) => {
    expect(selected(cornerTokens)).toBeNull();
  });
});
