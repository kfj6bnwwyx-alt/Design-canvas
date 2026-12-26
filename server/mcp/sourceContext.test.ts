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
  element: { source: null, page: '/', selector: 'h1', classes: '', text: 'Hi', html: '<h1>', ...more },
  changes: [{ prop: 'padding-top', from: '12px', to: '14px' }],
  status: 'pending',
});

describe('where the page says an element is written, as Claude is told of it', () => {
  it('is in the edit’s context as a hint, saying whose place it is', () => {
    expect(editContext(edit({ source: 'src/A.tsx:12:5' }), ctx).sourceHint).toMatchObject({
      file: 'src/A.tsx',
      line: 12,
      column: 5,
      of: 'the element',
      note: expect.stringContaining('a hint'),
    });
    expect(editContext(edit({ sourceWithin: 'src/B.tsx:3:1' }), ctx).sourceHint).toMatchObject({
      file: 'src/B.tsx',
      of: expect.stringContaining('around it'),
    });
    expect(editContext(edit(), ctx)).not.toHaveProperty('sourceHint');
  });

  it('is a hint to confirm in the instructions and the guide to edits, which still say how to search without it', () => {
    expect(INSTRUCTIONS).toMatch(/element\.source \(file:line:column\) is a hint/);
    expect(GUIDES.edits).toContain('Both are hints, not facts');
    expect(GUIDES.edits).toContain('element.sourceWithin');
  });
});
