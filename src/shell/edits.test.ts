import { describe, expect, it } from 'vitest';
import { ctx, el, same } from './editFixtures.ts';
import { toPayload } from './editSending.ts';
import { findEdit, originalValue, recordChange, type TrackedEdit } from './edits.ts';

describe('recordChange', () => {
  it('creates one edit per element in the SPEC payload shape', () => {
    const c = ctx();
    let edits: TrackedEdit[] = [];
    edits = recordChange(edits, el('a'), 'font-size', same('14px', '16px'), same('14px', '16px'), c);
    edits = recordChange(edits, el('a'), 'padding-top', same('12px', '16px'), same('12px', '16px'), c);
    edits = recordChange(edits, el('b'), 'gap', same('12px', '8px'), same('12px', '8px'), c);
    expect(toPayload(edits)).toEqual([
      {
        id: 'e_tst0_01',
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
      expect.objectContaining({ id: 'e_tst0_02', changes: [{ prop: 'gap', from: '12px', to: '8px' }] }),
    ]);
  });

  it('links an edit to the thread it answers, and keeps the link on later changes', () => {
    const c = ctx();
    let edits = recordChange([], el('a'), 'gap', same('12px', '16px'), same('12px', '16px'), c, null, 'f', '', 't1');
    expect(edits[0].edit.thread).toBe('t1');
    edits = recordChange(edits, el('a'), 'font-size', same('14px', '16px'), same('14px', '16px'), c);
    expect(edits[0].edit.thread).toBe('t1');
    const plain = recordChange([], el('b'), 'gap', same('12px', '16px'), same('12px', '16px'), c);
    expect(plain[0].edit).not.toHaveProperty('thread');
  });

  it('keeps the first from when a prop changes again', () => {
    const c = ctx();
    let edits = recordChange([], el('a'), 'font-size', same('14px', '16px'), same('14px', '16px'), c);
    edits = recordChange(edits, el('a'), 'font-size', same('16px', '18px'), same('16px', '18px'), c);
    expect(edits[0].edit.changes).toEqual([{ prop: 'font-size', from: '14px', to: '18px' }]);
  });

  it('drops a change that returns to the original, and an edit left empty', () => {
    const c = ctx();
    let edits = recordChange([], el('a'), 'font-size', same('14px', '16px'), same('14px', '16px'), c);
    edits = recordChange(edits, el('a'), 'margin-top', same('0px', '4px'), same('0px', '4px'), c);
    edits = recordChange(edits, el('a'), 'font-size', same('16px', '14px'), same('16px', '14px'), c);
    expect(edits[0].edit.changes).toEqual([{ prop: 'margin-top', from: '0px', to: '4px' }]);
    edits = recordChange(edits, el('a'), 'margin-top', same('4px', '0px'), same('4px', '0px'), c);
    expect(edits).toEqual([]);
  });

  it('ignores a no-op change on an untouched element', () => {
    expect(recordChange([], el('a'), 'font-size', same('14px', '14px'), same('14px', '14px'), ctx())).toEqual([]);
  });

  it('keeps breakpoint changes apart from all-widths ones', () => {
    const c = ctx();
    const tablet = { breakpoint: 'Tablet', media: '(min-width: 768px) and (max-width: 1279px)' };
    let edits = recordChange([], el('a'), 'padding-top', same('12px', '16px'), same('12px', '16px'), c);
    edits = recordChange(edits, el('a'), 'padding-top', same('16px', '24px'), same('16px', '24px'), c, tablet);
    expect(edits[0].edit.changes).toEqual([
      { prop: 'padding-top', from: '12px', to: '16px' },
      { prop: 'padding-top', from: '16px', to: '24px', ...tablet },
    ]);
    expect(originalValue(edits, el('a'), 'padding-top', tablet)).toBe('16px');
    expect(originalValue(edits, el('a'), 'padding-top', null)).toBe('12px');
    edits = recordChange(edits, el('a'), 'padding-top', same('24px', '16px'), same('24px', '16px'), c, tablet);
    expect(edits[0].edit.changes).toEqual([{ prop: 'padding-top', from: '12px', to: '16px' }]);
  });

  it('keeps payload classes and raw CSS apart', () => {
    const c = ctx();
    let edits = recordChange([], el('a'), 'padding-top', same('12px', '16px'), same('pt-3', 'pt-4'), c);
    edits = recordChange(edits, el('a'), 'padding-top', same('16px', '20px'), same('pt-4', 'pt-5'), c);
    expect(edits[0].edit.changes).toEqual([{ prop: 'padding-top', from: 'pt-3', to: 'pt-5' }]);
    expect(edits[0].values).toEqual({ 'padding-top|': { from: '12px', to: '20px' } });
    expect(originalValue(edits, el('a'), 'padding-top', null)).toBe('12px');
    // Back to 12px by hand: the change goes, whatever the classes say.
    edits = recordChange(edits, el('a'), 'padding-top', same('20px', '12px'), same('pt-5', 'pt-3'), c);
    expect(edits).toEqual([]);
  });

  it('flags a change off the scale, and clears the flag once it is back on', () => {
    const c = ctx();
    let edits = recordChange(
      [],
      el('a'),
      'padding-top',
      same('12px', '13.5px'),
      { from: 'pt-3', to: 'pt-[13.5px]', offScale: true },
      c,
    );
    expect(toPayload(edits)[0].changes).toEqual([
      { prop: 'padding-top', from: 'pt-3', to: 'pt-[13.5px]', offScale: true },
    ]);
    edits = recordChange(
      edits,
      el('a'),
      'padding-top',
      same('13.5px', '16px'),
      { from: 'pt-3', to: 'pt-4', offScale: false },
      c,
    );
    expect(toPayload(edits)[0].changes).toEqual([{ prop: 'padding-top', from: 'pt-3', to: 'pt-4' }]);
  });
});

describe('findEdit', () => {
  it('finds an edit by selector within its group, not across groups', () => {
    const c = ctx();
    const mirror = { ...el('a'), id: 'a-in-other-screen' };
    let edits = recordChange([], el('a'), 'gap', same('0px', '4px'), same('0px', '4px'), c);
    edits = recordChange(edits, mirror, 'gap', same('4px', '8px'), same('4px', '8px'), c);
    expect(edits).toHaveLength(1);
    expect(edits[0].edit.changes).toEqual([{ prop: 'gap', from: '0px', to: '8px' }]);
    edits = recordChange(edits, mirror, 'gap', same('0px', '2px'), same('0px', '2px'), c, null, 'v1', 'v1');
    expect(edits.map((t) => t.group)).toEqual(['', 'v1']);
  });

  it('matches an element across a #hash on the same page', () => {
    const c = ctx();
    const edits = recordChange(
      [],
      { ...el('a'), page: '/docs#intro' },
      'gap',
      same('0px', '4px'),
      same('0px', '4px'),
      c,
    );
    expect(findEdit(edits, { id: 'other', selector: el('a').selector, page: '/docs' })).toBe(edits[0]);
  });
});
