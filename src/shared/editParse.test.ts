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

  it.each([
    ['no classes, which Claude’s context reads', { ...edit, element: { ...edit.element, classes: undefined } }],
    ['no element', { ...edit, element: null }],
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
    ['more than ten files', { ...token, token: { name: '--brand', declaredIn: Array(11).fill('a.css') } }],
  ])('refuses %s', (_, bad) => {
    expect(isEdit(bad)).toBe(false);
  });

  it('refuses an element edit that also names a token', () => {
    expect(isEdit({ ...edit, token: { name: '--brand' } })).toBe(false);
  });
});
