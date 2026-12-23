import { expect, it } from 'vitest';
import type { Edit } from '../shared/edit.ts';
import { SimilarReaches, withReach } from './similarReaches.ts';

const reach = { count: 5, screens: 2 };
const edit = (page: string, selector: string) => ({ id: 'e1', element: { page, selector } }) as Edit;

it('gives an edit the count last taken for its element, wherever on the page it was', () => {
  const known = new SimilarReaches();
  known.note({ page: '/', selector: '.card' }, { count: 2, screens: 1 });
  known.note({ page: '/', selector: '.card' }, reach);
  expect(withReach([edit('/#top', '.card')], known.of)[0].similar).toEqual(reach);
});

it('leaves an edit nothing was counted for, and a token edit, as they are', () => {
  const known = new SimilarReaches();
  known.note({ page: '/', selector: '.card' }, reach);
  const others = [edit('/more', '.card'), edit('/', '.nav'), { id: 'e2', token: { name: '--x' } } as Edit];
  expect(withReach(others, known.of)).toEqual(others);
});

it('forgets the oldest past a hundred', () => {
  const known = new SimilarReaches();
  for (let i = 0; i <= 100; i++) known.note({ page: `/${i}`, selector: 'p' }, reach);
  expect(known.of({ page: '/0', selector: 'p' })).toBeUndefined();
  expect(known.of({ page: '/100', selector: 'p' })).toEqual(reach);
});
