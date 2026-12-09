// @vitest-environment happy-dom
import { expect, test } from 'vitest';
import { fellOut } from './keepFocus.ts';

test('focus on the body, or nowhere, has fallen out', () => {
  expect(fellOut(document.body, document.body)).toBe(true);
  expect(fellOut(null, document.body)).toBe(true);
});

test('focus on a control has not', () => {
  const button = document.createElement('button');
  document.body.append(button);
  expect(fellOut(button, document.body)).toBe(false);
});
