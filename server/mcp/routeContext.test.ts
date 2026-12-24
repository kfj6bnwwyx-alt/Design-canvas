import { describe, expect, it } from 'vitest';
import type { ProjectContext } from '../../src/shared/context.ts';
import type { ElementEdit } from '../../src/shared/edit.ts';
import { GUIDES, INSTRUCTIONS } from './instructions.ts';
import { editContext } from './resources.ts';

const ctx = { components: [], tokens: {}, tokenFiles: {}, breakpoints: {}, docs: [] } as unknown as ProjectContext;
const edit = (more: object = {}): ElementEdit => ({
  id: 'e_01',
  framework: 'react',
  css: 'none',
  element: { source: null, page: '/orders/1', selector: 'h1', classes: '', text: 'Order #1', html: '<h1>', ...more },
  changes: [{ prop: 'padding-top', from: '12px', to: '14px' }],
  status: 'pending',
});

describe('an edit on a param route, as Claude is told of it', () => {
  it('has the route in its context, and nothing of one where none is known', () => {
    expect(editContext(edit({ route: '/orders/:id' }), ctx)).toMatchObject({ route: '/orders/:id' });
    expect(editContext(edit(), ctx)).not.toHaveProperty('route');
  });

  it('is explained in the instructions and in the guide to edits', () => {
    expect(INSTRUCTIONS).toContain('element.route');
    expect(GUIDES.edits).toContain('element.route');
    expect(GUIDES.edits).toContain('element.alsoOn');
  });
});
