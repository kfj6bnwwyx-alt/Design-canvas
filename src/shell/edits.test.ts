import { describe, expect, it } from 'vitest';
import type { ElementSnapshot } from '../shared/protocol.ts';
import { type EditContext, formatEditId, originalValue, recordChange, type TrackedEdit, toPayload } from './edits.ts';

const el = (id: string) =>
  ({
    id,
    selector: '.card > .header',
    classes: 'header',
    text: 'Recent orders',
    html: '<div class="header">Recent orders</div>',
    page: '/',
  }) as ElementSnapshot;

const ctx = (): EditContext => {
  const ids = new Map<string, string>();
  return {
    framework: 'unknown',
    css: 'none',
    idFor: (id) => {
      if (!ids.has(id)) ids.set(id, formatEditId(ids.size + 1));
      return ids.get(id) ?? '';
    },
  };
};

describe('recordChange', () => {
  it('creates one edit per element in the SPEC payload shape', () => {
    const c = ctx();
    let edits: TrackedEdit[] = [];
    edits = recordChange(edits, el('a'), 'font-size', '14px', '16px', c);
    edits = recordChange(edits, el('a'), 'padding-top', '12px', '16px', c);
    edits = recordChange(edits, el('b'), 'gap', '12px', '8px', c);
    expect(toPayload(edits)).toEqual([
      {
        id: 'e_01',
        framework: 'unknown',
        css: 'none',
        element: {
          source: null,
          page: '/',
          selector: '.card > .header',
          classes: 'header',
          text: 'Recent orders',
          html: '<div class="header">Recent orders</div>',
        },
        changes: [
          { prop: 'font-size', from: '14px', to: '16px' },
          { prop: 'padding-top', from: '12px', to: '16px' },
        ],
        status: 'pending',
      },
      expect.objectContaining({ id: 'e_02', changes: [{ prop: 'gap', from: '12px', to: '8px' }] }),
    ]);
  });

  it('keeps the first from when a prop changes again', () => {
    const c = ctx();
    let edits = recordChange([], el('a'), 'font-size', '14px', '16px', c);
    edits = recordChange(edits, el('a'), 'font-size', '16px', '18px', c);
    expect(edits[0].edit.changes).toEqual([{ prop: 'font-size', from: '14px', to: '18px' }]);
  });

  it('drops a change that returns to the original, and an edit left empty', () => {
    const c = ctx();
    let edits = recordChange([], el('a'), 'font-size', '14px', '16px', c);
    edits = recordChange(edits, el('a'), 'margin-top', '0px', '4px', c);
    edits = recordChange(edits, el('a'), 'font-size', '16px', '14px', c);
    expect(edits[0].edit.changes).toEqual([{ prop: 'margin-top', from: '0px', to: '4px' }]);
    edits = recordChange(edits, el('a'), 'margin-top', '4px', '0px', c);
    expect(edits).toEqual([]);
  });

  it('ignores a no-op change on an untouched element', () => {
    expect(recordChange([], el('a'), 'font-size', '14px', '14px', ctx())).toEqual([]);
  });

  it('keeps breakpoint changes apart from all-widths ones', () => {
    const c = ctx();
    const tablet = { breakpoint: 'Tablet', media: '(min-width: 768px) and (max-width: 1279px)' };
    let edits = recordChange([], el('a'), 'padding-top', '12px', '16px', c);
    edits = recordChange(edits, el('a'), 'padding-top', '16px', '24px', c, tablet);
    expect(edits[0].edit.changes).toEqual([
      { prop: 'padding-top', from: '12px', to: '16px' },
      { prop: 'padding-top', from: '16px', to: '24px', ...tablet },
    ]);
    expect(originalValue(edits, 'a', 'padding-top', tablet)).toBe('16px');
    expect(originalValue(edits, 'a', 'padding-top', null)).toBe('12px');
    edits = recordChange(edits, el('a'), 'padding-top', '24px', '16px', c, tablet);
    expect(edits[0].edit.changes).toEqual([{ prop: 'padding-top', from: '12px', to: '16px' }]);
  });
});
