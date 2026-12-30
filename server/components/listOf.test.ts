import { expect, it } from 'vitest';
import type { ComponentInfo } from '../../src/shared/components.ts';
import { listOf } from './listOf.ts';

const one = (name: string, more: Partial<ComponentInfo> = {}): ComponentInfo => ({
  id: `a.tsx#${name}`,
  name,
  file: 'a.tsx',
  line: 1,
  end: 2,
  page: false,
  maybePage: false,
  uses: ['b.tsx'],
  ...more,
});

it('lists no page, nor what may be one, and counts the files that use each', () => {
  const components = [
    one('Card'),
    one('Home', { page: true }),
    one('Layout', { maybePage: true }),
    one('Unused', { uses: [] }),
  ];
  const index = { components, pages: [], maybePages: [], routes: {}, complete: false };
  expect(listOf(index)).toEqual({
    components: [{ id: 'a.tsx#Card', name: 'Card', file: 'a.tsx', uses: 1 }],
    complete: false,
    more: 0,
  });
});
