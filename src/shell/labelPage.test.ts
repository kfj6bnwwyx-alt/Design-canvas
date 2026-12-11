import { expect, test } from 'vitest';
import { DRAFT_BASE } from '../shared/drafts.ts';
import { pageInLabel } from './labelPage.ts';

test('a screen with only its device for a name shows its page', () => {
  expect(pageInLabel({ path: '/en/agents' })).toBe('/en/agents');
  expect(pageInLabel({ path: '/', name: '  ' })).toBe('/');
});

test('a named screen, a variant and a draft say what they are already', () => {
  expect(pageInLabel({ path: '/checkout', name: 'Checkout' })).toBeNull();
  expect(pageInLabel({ path: '/checkout', variant: { of: 'a', name: 'Variant A' } })).toBeNull();
  expect(pageInLabel({ path: `${DRAFT_BASE}pricing` })).toBeNull();
});
