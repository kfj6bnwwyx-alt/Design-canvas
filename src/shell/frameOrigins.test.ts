import { expect, it } from 'vitest';
import { frameUrl, isFrameOrigin } from './frameOrigins.ts';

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
