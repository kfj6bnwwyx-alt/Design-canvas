import { describe, expect, it } from 'vitest';
import { pagesOf, patternsOf, type RouteNode } from './routeTree.ts';

const node = (path: string | null, children: RouteNode[] = [], more: Partial<RouteNode> = {}): RouteNode => ({
  path,
  children,
  ...more,
});
const index = node(null, [], { index: true });

describe('patternsOf', () => {
  it('joins params through nested routes and layouts, where a route is a page', () => {
    const tree = [
      node('/', [
        index,
        node(null, [node('orders', [index, node(':id', [index, node('items/:item'), node('edit')]), node('new')])]),
      ]),
    ];
    expect(patternsOf(tree)).toEqual(['/orders/:id', '/orders/:id/items/:item', '/orders/:id/edit']);
    expect(pagesOf(tree)).toEqual(['/', '/orders', '/orders/new']);
  });

  it('leaves out a parent that has children and no index, as for a static page', () => {
    expect(patternsOf([node('/orders/:id', [node('items')])])).toEqual(['/orders/:id/items']);
  });

  it('leaves out every other dynamic part, and all under it', () => {
    for (const path of ['files/*', ':id?', ':id(\\d+)', 'post-:id', '$id', '*'])
      expect(patternsOf([node(path, [index, node(':x')])]), path).toEqual([]);
  });

  it('leaves out a route that was not read as one page, and all under it', () => {
    expect(patternsOf([node('orders', [node(':id')], { unknown: true })])).toEqual([]);
  });
});
