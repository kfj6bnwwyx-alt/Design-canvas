import { describe, expect, it } from 'vitest';
import { draftPage } from '../shared/drafts.ts';
import { parseRoutes } from '../shared/routePatterns.ts';
import { storyPath } from '../shared/stories.ts';
import { editPagesFor, NO_ROUTES } from './editPages.ts';

const pages = editPagesFor(
  parseRoutes({ read: true, paths: ['/orders/new'], patterns: ['/orders/:id', '/:section/:page'] }),
);

describe('editPagesFor', () => {
  it('makes the addresses of a param route one page, and tells them from the same address', () => {
    expect(pages.same('/orders/1', '/orders/2')).toBe(true);
    expect(pages.isSibling('/orders/1', '/orders/2')).toBe(true);
    expect(pages.same('/orders/1#a', '/orders/1')).toBe(true);
    expect(pages.isSibling('/orders/1#a', '/orders/1')).toBe(false);
    expect(pages.same('/orders/new', '/orders/1')).toBe(false);
    expect(pages.routeOf('/orders/2')).toBe('/orders/:id');
    expect(pages.routeOf('/orders/new')).toBeNull();
    expect(pages.keyOf('/orders/1#a')).toBe(pages.keyOf('/orders/2'));
    expect(pages.keyOf('/orders/1?a=1')).not.toBe(pages.keyOf('/orders/2'));
    expect(pages.keyOf('/orders/new#a')).toBe('/orders/new');
  });

  it("never takes a draft's address for one of the app's", () => {
    expect(pages.routeOf(draftPage('plan'))).toBeNull();
    expect(pages.same(draftPage('plan'), draftPage('idea'))).toBe(false);
  });

  it('puts a story on no route, though the app has one its page would match', () => {
    const slug = editPagesFor(parseRoutes({ read: true, paths: [], patterns: ['/:slug'] }));
    const [one, two] = [storyPath('forms-button--default'), storyPath('forms-input--error')];
    expect(slug.routeOf(one)).toBeNull();
    expect(slug.apartOf(one)).toBeNull();
    expect(editPagesFor({ paths: [], patterns: ['/:slug'], apart: ['/:slug'] }).apartOf(one)).toBeNull();
    expect(slug.keyOf(one)).toBe(one);
    expect(slug.keyOf(one)).not.toBe(slug.keyOf(two));
    expect(slug.same(one, two)).toBe(false);
    expect(slug.isSibling(one, two)).toBe(false);
    expect(slug.same(one, '/iframe.html?id=other')).toBe(false);
    expect(slug.routeOf('/about')).toBe('/:slug');
  });

  it('is what the board did before it knew of routes, where none could be read', () => {
    const unread = parseRoutes({ read: false, paths: [], patterns: ['/orders/:id'] });
    expect(editPagesFor(unread)).toBe(NO_ROUTES);
    expect(NO_ROUTES.same('/orders/1', '/orders/2')).toBe(false);
    expect(NO_ROUTES.same('/orders/1#a', '/orders/1')).toBe(true);
    expect(NO_ROUTES.routeOf('/orders/1')).toBeNull();
  });
});
