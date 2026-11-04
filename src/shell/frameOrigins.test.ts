import { expect, it } from 'vitest';
import { frameUrl, isFrameOrigin, pagePath } from './frameOrigins.ts';

const origins = { app: 'http://localhost:1', draft: 'http://localhost:2' };

it('loads drafts from their own origin and everything else from the app', () => {
  expect(frameUrl(origins, '/orders')).toBe('http://localhost:1/orders');
  expect(frameUrl(origins, '/__canvas-draft/pricing')).toBe('http://localhost:2/__canvas-draft/pricing');
});

it('only trusts messages from those two', () => {
  expect(isFrameOrigin(origins, 'http://localhost:1')).toBe(true);
  expect(isFrameOrigin(origins, 'http://localhost:2')).toBe(true);
  expect(isFrameOrigin(origins, 'http://localhost:3')).toBe(false);
  expect(isFrameOrigin(origins, 'null')).toBe(false);
});

it('takes a path only from an address on the origin that sent it', () => {
  expect(pagePath('http://localhost:1/a?b#c', origins.app)).toBe('/a?b#c');
  expect(pagePath('http://localhost:2/a', origins.app)).toBeNull();
  expect(pagePath('foo:@evil.example/', origins.app)).toBeNull();
  expect(pagePath('not a url', origins.app)).toBeNull();
  // An address with no origin reads as "null", which is no reason to believe a message from a sandboxed page.
  expect(pagePath('foo:@evil.example/', 'null')).toBeNull();
});
