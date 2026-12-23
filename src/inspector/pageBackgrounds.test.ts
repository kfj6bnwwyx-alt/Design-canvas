import { expect, it } from 'vitest';
import { backgroundAddresses, pictureAddresses } from './pageBackgrounds.ts';

it('takes the http addresses from a computed background-image, not gradients or data', () => {
  expect(
    backgroundAddresses(
      'linear-gradient(red, blue), url("https://cdn.example/a.png"), url("data:image/png;base64,AA"), url("http://localhost:5173/b.jpg")',
    ),
  ).toEqual(['https://cdn.example/a.png', 'http://localhost:5173/b.jpg']);
  expect(backgroundAddresses('none')).toEqual([]);
});

it('takes the pictures of a mask, a border, a list and content too, and leaves one that points into a file', () => {
  const style: Record<string, string> = {
    'background-image': 'url("http://a.test/bg.svg#part")',
    'mask-image': 'url("http://a.test/mask.svg"), url("http://a.test/masks.svg#m"), url("#local")',
    'border-image-source': 'url("http://a.test/border.png")',
    'list-style-image': 'url("http://a.test/dot.png")',
    content: 'url("http://a.test/badge.png") / "New"',
  };
  expect(pictureAddresses({ getPropertyValue: (prop) => style[prop] ?? '' })).toEqual([
    'http://a.test/bg.svg#part',
    'http://a.test/mask.svg',
    'http://a.test/border.png',
    'http://a.test/dot.png',
    'http://a.test/badge.png',
  ]);
  expect(pictureAddresses({ getPropertyValue: () => 'none' })).toEqual([]);
});
