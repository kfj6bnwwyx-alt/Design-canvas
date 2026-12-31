import { expect, it } from 'vitest';
import { editPagesFor } from '../model/editPages.ts';
import type { Edit } from '../shared/edit.ts';
import { SimilarReaches, withReach } from './similarReaches.ts';

const reach = { count: 5, screens: 2 };
const edit = (page: string, selector: string) => ({ id: 'e1', element: { page, selector } }) as Edit;

it('gives an edit the count last taken for its element, wherever on the page it was', () => {
  const known = new SimilarReaches();
  known.note({ page: '/', selector: '.card' }, { count: 2, screens: 1 });
  known.note({ page: '/', selector: '.card' }, reach);
  expect(withReach([edit('/#top', '.card')], (at) => known.of(at))[0].similar).toEqual(reach);
});

it('leaves an edit nothing was counted for, and a token edit, as they are', () => {
  const known = new SimilarReaches();
  known.note({ page: '/', selector: '.card' }, reach);
  const others = [edit('/more', '.card'), edit('/', '.nav'), { id: 'e2', token: { name: '--x' } } as Edit];
  expect(withReach(others, (at) => known.of(at))).toEqual(others);
});

it('forgets the oldest past a hundred', () => {
  const known = new SimilarReaches();
  for (let i = 0; i <= 100; i++) known.note({ page: `/${i}`, selector: 'p' }, reach);
  expect(known.of({ page: '/0', selector: 'p' })).toBeUndefined();
  expect(known.of({ page: '/100', selector: 'p' })).toEqual(reach);
});

it('gives an edit on one address of a param route the count last taken on any of them', () => {
  const known = new SimilarReaches();
  const pages = editPagesFor({ paths: [], patterns: ['/orders/:id'] });
  known.note({ page: '/orders/1', selector: '.row' }, { count: 2, screens: 1 });
  known.note({ page: '/orders/2', selector: '.row' }, reach);
  expect(known.of({ page: '/orders/1', selector: '.row' }, pages)).toEqual(reach);
  expect(known.of({ page: '/orders/3', selector: '.row' }, pages)).toEqual(reach);
  // Without the route, each address has its own.
  expect(known.of({ page: '/orders/1', selector: '.row' })).toEqual({ count: 2, screens: 1 });
  expect(known.of({ page: '/orders/3', selector: '.row' })).toBeUndefined();
});
