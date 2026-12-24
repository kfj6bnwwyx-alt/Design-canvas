import { describe, expect, it } from 'vitest';
import type { ElementEdit } from '../../src/shared/edit.ts';
import { planSwap, type SearchOutcome, type SolePlace } from './swapPlan.ts';

const edit: ElementEdit = {
  id: 'e1',
  framework: 'react',
  css: 'tailwind',
  status: 'pending',
  element: {
    source: null,
    page: '/',
    selector: '.card',
    classes: 'card p-4 m-2',
    text: '',
    html: '<div class="card">',
  },
  changes: [
    { prop: 'padding-top', from: 'p-4', to: 'p-6' },
    { prop: 'margin-top', from: 'm-2', to: 'm-4' },
  ],
};
const sole: SolePlace = {
  file: 'src/Card.tsx',
  hash: 'h',
  line: 12,
  classes: [
    { name: 'm-2', offset: 40 },
    { name: 'card', offset: 44 },
    { name: 'p-4', offset: 49 },
  ],
  tag: 'div',
  commented: false,
  generated: null,
  unwritable: null,
};
const outcome = (place: Partial<SolePlace> = {}, more: Partial<SearchOutcome> = {}): SearchOutcome => ({
  count: 1,
  incomplete: null,
  sole: { ...sole, ...place },
  ...more,
});
const why = (found: SearchOutcome, e = edit) => {
  const answer = planSwap(e, found);
  return 'refused' in answer ? [answer.refused.reason, answer.refused.count] : null;
};

describe('planSwap', () => {
  it('says where each class is, in the one place', () => {
    expect(planSwap(edit, outcome())).toEqual({
      plan: {
        file: 'src/Card.tsx',
        line: 12,
        hash: 'h',
        swaps: [
          { from: 'p-4', to: 'p-6', offset: 49 },
          { from: 'm-2', to: 'm-4', offset: 40 },
        ],
      },
    });
  });

  it.each(['Card', 'motion.div', 'Foo.Bar'])('takes a component’s tag, %s, which may render the element', (tag) => {
    expect(why(outcome({ tag }))).toBeNull();
  });

  it.each([
    ['nothing found', { count: 0, incomplete: null, sole: null }, 'none', 0],
    ['two places', { count: 2, incomplete: null, sole: null }, 'several', 2],
    ['two places in a search that ended early', { count: 2, incomplete: 'tooMuch', sole: null }, 'several', 2],
    ['one place in a search that ended early', outcome({}, { incomplete: 'tooMuch' }), 'tooMuch', 1],
    ['one place and a file not read', outcome({}, { incomplete: 'unread' }), 'unread', 1],
    ['one place and a link not followed', outcome({}, { incomplete: 'link' }), 'link', 1],
    ['none, in a search that ended early', { count: 0, incomplete: 'tooMuch', sole: null }, 'tooMuch', 0],
    ['a place outside the project', outcome({ file: null }), 'outside', 1],
    ['a generated file', outcome({ generated: 'git ignores it' }), 'generated', 1],
    ['a string that is no attribute', outcome({ classes: null, tag: null }), 'notList', 1],
    ['an attribute of no tag', outcome({ tag: null }), 'notList', 1],
    ['a comment', outcome({ commented: true }), 'comment', 1],
    ['another tag', outcome({ tag: 'span' }), 'tag', 1],
    ['a file the guard refuses', outcome({ unwritable: 'size' }), 'file', 1],
    ['a class the source has twice', outcome({ classes: [...sole.classes!, sole.classes![2]] }), 'repeated', 1],
  ] as [string, SearchOutcome, string, number][])('refuses %s', (_name, found, reason, count) => {
    expect(why(found)).toEqual([reason, count]);
  });

  it('refuses an element whose tag is not told', () => {
    expect(why(outcome(), { ...edit, element: { ...edit.element, html: '' } })).toEqual(['tag', 1]);
  });

  it('refuses an edit that is no swap, wherever its classes are', () => {
    const changes = [{ prop: 'padding-top', from: 'p-4', to: 'pt-6' }];
    expect(why(outcome(), { ...edit, changes })).toEqual(['utility', 0]);
  });
});
