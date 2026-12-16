import { expect, it } from 'vitest';
import { mapCssUrls } from './cssUrls.ts';
import { SharedImages } from './sharedImages.ts';

it('writes one copy for an address however often it is used, and none for those not used', () => {
  const shared = new SharedImages(
    new Map([
      ['https://a/x.png', 'data:image/png;base64,AA'],
      ['https://a/unused.png', 'data:image/png;base64,BB'],
    ]),
  );
  const css = 'a{background:url(https://a/x.png)} b{background:url(https://a/x.png), url(https://a/other.png)}';
  const out = mapCssUrls(css, (u) => shared.use(u));
  expect(out).toBe('a{background:var(--canvas-img-0)} b{background:var(--canvas-img-0), url(https://a/other.png)}');
  expect(shared.style()).toBe(
    '<style data-canvas-images>:root{--canvas-img-0:url("data:image/png;base64,AA")}</style>',
  );
  expect(new SharedImages(new Map()).style()).toBe('');
});
