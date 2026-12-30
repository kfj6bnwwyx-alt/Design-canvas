import { describe, expect, it } from 'vitest';
import { isEdit } from './editParse.ts';

const edit = {
  id: 'e1',
  status: 'pending',
  element: { source: null, page: '/', selector: '.a', classes: 'a', text: 'Hi', html: '<a>Hi</a>' },
  changes: [{ prop: 'padding-top', from: '1px', to: '2px' }],
};

describe('isEdit', () => {
  it('takes a whole edit, and a variant’s id', () => {
    expect(isEdit(edit)).toBe(true);
    expect(isEdit({ ...edit, id: 'e1~f2' })).toBe(true);
  });

  it('takes the places a page gives, and an element with none', () => {
    const placed = (more: object) => isEdit({ ...edit, element: { ...edit.element, ...more } });
    expect(placed({ source: 'src/Card.tsx:12:5' })).toBe(true);
    expect(placed({ sourceWithin: 'src/Card.tsx:12:5' })).toBe(true);
    expect(placed({ source: undefined })).toBe(true);
  });

  it.each([
    ['no classes, which Claude’s context reads', { ...edit, element: { ...edit.element, classes: undefined } }],
    ['no element', { ...edit, element: null }],
    ['a place out of the project', { ...edit, element: { ...edit.element, source: '../x.ts:1:1' } }],
    ['a place that is none', { ...edit, element: { ...edit.element, source: 'src/x.ts' } }],
    ['a place around it that is none', { ...edit, element: { ...edit.element, sourceWithin: '/etc/x:1:1' } }],
    ['an odd id', { ...edit, id: '../x' }],
    ['no changes', { ...edit, changes: [] }],
    ['a change without values', { ...edit, changes: [{ prop: 'x' }] }],
    ['far too many changes', { ...edit, changes: Array(51).fill(edit.changes[0]) }],
    [
      'text too long to be what the inspector sends',
      { ...edit, element: { ...edit.element, text: 'x'.repeat(10_001) } },
    ],
  ])('refuses %s', (_, bad) => {
    expect(isEdit(bad)).toBe(false);
  });
});

describe('isEdit for a change that names tokens', () => {
  const change = {
    prop: 'background-color',
    from: '#feffee',
    to: 'var(--card)',
    token: '--card',
    fromToken: '--surface',
  };

  it('takes the token a change uses and the one its value came from', () => {
    expect(isEdit({ ...edit, changes: [change] })).toBe(true);
    expect(isEdit({ ...edit, changes: [{ ...change, token: undefined }] })).toBe(true);
    expect(isEdit({ ...edit, changes: [{ ...change, fromToken: undefined }] })).toBe(true);
  });

  it.each([
    ['a token that is no custom property', { ...change, token: 'card' }],
    ['a token with characters that end a rule', { ...change, token: '--a;b' }],
    ['a token that is not text', { ...change, token: 4 }],
    ['a token its value does not use', { ...change, to: 'red' }],
    ['a token that is another’s in its value', { ...change, to: 'var(--other)' }],
    ['a from-token that is no custom property', { ...change, fromToken: 'var(--surface)' }],
    ['a from-token over a hundred characters', { ...change, fromToken: `--${'a'.repeat(101)}` }],
  ])('refuses %s', (_, bad) => {
    expect(isEdit({ ...edit, changes: [bad] })).toBe(false);
  });
});

describe('isEdit for a token', () => {
  const token = {
    id: 'e_tok',
    framework: 'html',
    css: 'none',
    status: 'pending',
    token: { name: '--brand', declaredIn: ['style.css'] },
    changes: [{ prop: '--brand', from: '#111111', to: '#ff0000' }],
  };

  it('takes one change of the token’s own value, with or without the files that declare it', () => {
    expect(isEdit(token)).toBe(true);
    expect(isEdit({ ...token, token: { name: '--brand' } })).toBe(true);
  });

  it('takes the selector of the theme whose declaration it changes, and no other kind of text', () => {
    for (const selector of ['.dark', ':root.dark', '[data-theme="dark"]', 'html[data-theme=dark]']) {
      expect(isEdit({ ...token, token: { name: '--brand', selector } }), selector).toBe(true);
    }
    for (const selector of ['', '.a { x: y }', '.a;', '/* x */', 'a\\b', `.${'a'.repeat(120)}`, 4]) {
      expect(isEdit({ ...token, token: { name: '--brand', selector } }), String(selector)).toBe(false);
    }
  });

  it('takes the media queries the page also declares the token under, as plain text', () => {
    const media = ['(min-width: 5000px)', 'print'];
    expect(isEdit({ ...token, token: { name: '--brand', media } })).toBe(true);
    for (const bad of [
      ['.a { x: y }'],
      [''],
      'print',
      [4],
      Array.from({ length: 5 }, () => 'print'),
      ['a'.repeat(121)],
    ]) {
      expect(isEdit({ ...token, token: { name: '--brand', media: bad } }), JSON.stringify(bad)).toBe(false);
    }
  });

  it('takes the declared text as its from, and the computed value beside it', () => {
    const declared = {
      ...token,
      token: { name: '--brand', computed: '#3b82f6' },
      changes: [{ prop: '--brand', from: 'var(--blue-500)', to: '#ff0000' }],
    };
    expect(isEdit(declared)).toBe(true);
  });

  it.each([
    ['a name that is no custom property', { ...token, token: { name: 'brand' } }],
    ['a name with characters that end a rule', { ...token, token: { name: '--a;b' } }],
    ['a name over a hundred characters', { ...token, token: { name: `--${'a'.repeat(101)}` } }],
    ['a change of another property', { ...token, changes: [{ prop: '--other', from: 'a', to: 'b' }] }],
    ['two changes', { ...token, changes: [token.changes[0], token.changes[0]] }],
    ['a breakpoint on it', { ...token, changes: [{ ...token.changes[0], media: '(min-width: 1px)' }] }],
    ['a value over 500 characters', { ...token, changes: [{ ...token.changes[0], to: 'x'.repeat(501) }] }],
    ['an element as well', { ...token, element: edit.element }],
    ['files that are not text', { ...token, token: { name: '--brand', declaredIn: [1] } }],
    ['a value with a bracket left open', { ...token, changes: [{ ...token.changes[0], to: 'calc(1px' }] }],
    ['a from that holds a fetch', { ...token, changes: [{ ...token.changes[0], from: 'url(x)' }] }],
    ['a from with a declaration break', { ...token, changes: [{ ...token.changes[0], from: 'red; color: blue' }] }],
    ['a computed value that is not one', { ...token, token: { name: '--brand', computed: 'a;b' } }],
    ['an absolute file', { ...token, token: { name: '--brand', declaredIn: ['/etc/passwd'] } }],
    ['a file that leaves the project', { ...token, token: { name: '--brand', declaredIn: ['../x.css'] } }],
    ['a file with a backslash', { ...token, token: { name: '--brand', declaredIn: ['a\\b.css'] } }],
    ['more than ten files', { ...token, token: { name: '--brand', declaredIn: Array(11).fill('a.css') } }],
  ])('refuses %s', (_, bad) => {
    expect(isEdit(bad)).toBe(false);
  });

  it('refuses an element edit that also names a token', () => {
    expect(isEdit({ ...edit, token: { name: '--brand' } })).toBe(false);
  });
});

describe('isEdit for a change a variant class overrides', () => {
  const change = { prop: 'padding-top', from: 'p-2', to: 'p-4', overriddenBy: 'md:p-6' };

  it('takes the variant class in force', () => {
    expect(isEdit({ ...edit, changes: [change] })).toBe(true);
    expect(isEdit({ ...edit, changes: [{ ...change, overriddenBy: undefined }] })).toBe(true);
  });

  it.each([
    ['a class with no variant', { ...change, overriddenBy: 'p-6' }],
    ['text that is not a class', { ...change, overriddenBy: 'md: p-6' }],
    ['something that is not text', { ...change, overriddenBy: true }],
    ['a class too long to be one', { ...change, overriddenBy: `md:${'p'.repeat(200)}` }],
  ])('refuses %s', (_, bad) => {
    expect(isEdit({ ...edit, changes: [bad] })).toBe(false);
  });
});

describe('isEdit for an edit that says how far it reaches', () => {
  it('takes a count and the screens it is over', () => {
    expect(isEdit({ ...edit, similar: { count: 5, screens: 2 } })).toBe(true);
    expect(isEdit({ ...edit, similar: { count: 201, screens: 1, atLeast: true } })).toBe(true);
  });

  it.each([
    ['no screens', { count: 5 }],
    ['none at all', { count: 0, screens: 0 }],
    ['more than a board holds', { count: 5, screens: 5000 }],
    ['words', { count: 'many', screens: 2 }],
    ['a bare number', 5],
  ])('refuses %s', (_, similar) => {
    expect(isEdit({ ...edit, similar })).toBe(false);
  });
});

describe('isEdit for an element on a param route', () => {
  const on = (more: object) => ({ ...edit, element: { ...edit.element, ...more } });

  it('takes the route and the other addresses the canvas names', () => {
    expect(isEdit(on({ route: '/orders/:id', alsoOn: ['/orders/2', '/orders/3?tab=a'] }))).toBe(true);
    expect(isEdit(on({ route: '/orders/:id' }))).toBe(true);
  });

  it('refuses a route with no param, one that is no path, and addresses off the app or too many', () => {
    for (const route of ['/orders', '/orders/*', 'orders/:id', '//evil.example/:id', 7])
      expect(isEdit(on({ route })), String(route)).toBe(false);
    for (const alsoOn of ['/orders/2', ['//evil.example/2'], [3], Array(11).fill('/orders/2')])
      expect(isEdit(on({ route: '/orders/:id', alsoOn })), String(alsoOn)).toBe(false);
  });
});

describe('isEdit for a shadow', () => {
  const layered = Array(16).fill('rgba(0, 0, 0, 0.07) 0px 1px 2px 0px').join(', ');
  const changed = (prop: string) => ({ ...edit, changes: [{ prop, from: 'none', to: layered }] });

  it('takes a shadow of many layers, which is longer than any other value', () => {
    expect(isEdit(changed('box-shadow'))).toBe(true);
    expect(isEdit(changed('padding-top'))).toBe(false);
  });
});

describe('isEdit for a radius of several classes', () => {
  it('takes a from and a to that each name two', () => {
    const changes = [{ prop: 'border-radius', from: 'rounded-lg rounded-tl-none', to: 'rounded-t-lg rounded-b-none' }];
    expect(isEdit({ ...edit, changes })).toBe(true);
  });
});
