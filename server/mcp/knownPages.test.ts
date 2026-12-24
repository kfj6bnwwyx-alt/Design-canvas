import { describe, expect, it } from 'vitest';
import { whyNotKnown } from './knownPages.ts';

const why = whyNotKnown({
  boardPages: () => ['/', '/orders', '/item/7'],
  routes: async () => ({ paths: ['/about', '/#/help'], dynamic: true, read: true }),
});

describe('whyNotKnown', () => {
  it.each(['/', '/orders', '/orders/', '/item/7', '/about', '/#/help', '/__canvas-draft/idea'])(
    'lets %s',
    async (page) => {
      expect(await why(page)).toBeNull();
    },
  );

  it.each([
    '/item/8',
    '/item/sk-secret',
    '/orders/secret',
    '/orders?k=secret',
    '/about#secret',
    '/?secret',
    '/about?a#/help',
    '/%61bout',
    '/ABOUT',
    '/about//',
  ])('refuses %s, though a route with a param might fit it', async (page) => {
    expect(await why(page)).toContain("isn't a page the board shows");
  });

  it('goes by the board alone where the routes can’t be read', async () => {
    const failing = whyNotKnown({ boardPages: () => ['/orders'], routes: () => Promise.reject(new Error('no')) });
    expect(await failing('/orders')).toBeNull();
    expect(await failing('/about')).toContain('/about');
  });
});
