import { describe, expect, it } from 'vitest';
import { reachPlace, withCleanReach } from './componentReach.ts';
import type { Edit } from './edit.ts';
import { isEdit } from './editParse.ts';

const componentReach = { name: 'Button', file: 'src/ui/Button.tsx', line: 3, reach: 'every' };
const edit = (more: object = {}): Edit =>
  ({
    id: 'e_1',
    framework: 'react',
    css: 'none',
    status: 'pending',
    element: {
      source: 'src/ui/Button.tsx:5:5',
      page: '/',
      selector: '.btn',
      classes: 'btn',
      text: 'Save',
      html: '<button>',
    },
    changes: [{ prop: 'border-radius', from: '4px', to: '8px' }],
    ...more,
  }) as Edit;

describe('componentReach', () => {
  it('keeps a well-formed one, with where it is used and that it is a list', () => {
    const full = { ...componentReach, reach: 'one', usedIn: 'src/pages/Home.tsx:4:7', inList: true, end: 30 };
    expect(withCleanReach(edit({ componentReach: full }))).toEqual(edit({ componentReach: full }));
  });

  it.each([
    ['a bad reach', { reach: 'some' }],
    ['a file outside the project', { file: '../x.tsx' }],
    ['a line of nothing', { line: 0 }],
    ['a name too long', { name: 'x'.repeat(101) }],
    ['no name', { name: '' }],
    ['a used place that is none', { usedIn: 'Home.tsx' }],
    ['a last line before the first', { end: 1 }],
    ['a last line that is none', { end: '30' }],
    ['a list that is not one', { inList: 'yes' }],
  ])('drops the field and keeps the edit for %s', (_, wrong) => {
    const kept = withCleanReach(edit({ componentReach: { ...componentReach, ...wrong } }));
    expect(kept).toEqual(edit());
    expect(isEdit(kept)).toBe(true);
  });

  it('leaves an edit saved without it as it was', () => {
    const old = edit();
    expect(withCleanReach(old)).toBe(old);
    expect(isEdit(old)).toBe(true);
  });

  it('has a place to preview at only where the element is written in the component’s own file', () => {
    expect(reachPlace(edit({ componentReach }))).toBe('src/ui/Button.tsx:5:5');
    expect(reachPlace(edit())).toBeNull();
    expect(reachPlace(edit({ componentReach: { ...componentReach, file: 'src/ui/Card.tsx' } }))).toBeNull();
  });
});
