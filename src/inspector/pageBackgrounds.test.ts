import { expect, it } from 'vitest';
import { backgroundAddresses } from './pageBackgrounds.ts';

it('takes the http addresses from a computed background-image, not gradients or data', () => {
  expect(
    backgroundAddresses(
      'linear-gradient(red, blue), url("https://cdn.example/a.png"), url("data:image/png;base64,AA"), url("http://localhost:5173/b.jpg")',
    ),
  ).toEqual(['https://cdn.example/a.png', 'http://localhost:5173/b.jpg']);
  expect(backgroundAddresses('none')).toEqual([]);
});
