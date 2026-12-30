import { expect, test } from 'vitest';
import { draftPage } from '../shared/drafts.ts';
import { pageName } from './pageName.ts';

const PAGE = draftPage('placed-html-order-placed-celebration');

test('a page of the app is its address', () => {
  expect(pageName('/basket.html', [{ path: '/basket.html', name: 'Basket' }])).toBe('/basket.html');
});

test('a draft is called what its screen is', () => {
  expect(pageName(PAGE, [{ path: PAGE, name: ' Order placed – celebration ' }])).toBe(
    'Draft · Order placed – celebration',
  );
});

test('a draft no named screen shows is its file name', () => {
  const slug = 'Draft · placed-html-order-placed-celebration';
  expect(pageName(PAGE, [])).toBe(slug);
  expect(pageName(PAGE, [{ path: PAGE, name: '  ' }])).toBe(slug);
});

test('a variant’s name is not the page’s', () => {
  const variant = { path: PAGE, name: 'Mine', variant: { of: 'a', name: 'Variant A' } };
  expect(pageName(PAGE, [variant, { path: PAGE, name: 'Celebration' }])).toBe('Draft · Celebration');
});
