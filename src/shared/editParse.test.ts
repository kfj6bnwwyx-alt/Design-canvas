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
