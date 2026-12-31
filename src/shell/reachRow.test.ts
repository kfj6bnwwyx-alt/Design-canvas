import { describe, expect, it } from 'vitest';
import type { TrackedEdit } from '../model/edits.ts';
import { reachNotes } from './reachRow.ts';

const mk = (id: string, reach: 'every' | 'one', values: Record<string, [string, string]>) =>
  ({
    group: '',
    elementId: id,
    edit: {
      id,
      element: { page: '/', selector: `.${id}`, text: 'Save', html: '<button>', source: 'src/B.tsx:5:5' },
      componentReach: { name: 'B', file: 'src/B.tsx', line: 3, reach },
      changes: Object.keys(values).map((prop) => ({ prop })),
    },
    values: Object.fromEntries(Object.entries(values).map(([p, [from, to]]) => [`${p}|`, { from, to }])),
  }) as unknown as TrackedEdit;
const never = () => false;

describe('what a row says of how far its edit goes', () => {
  it('is said on both of two that change one property for every one', () => {
    const [a, b] = [mk('a', 'every', { gap: ['1px', '8px'] }), mk('b', 'every', { gap: ['2px', '4px'] })];
    const said = 'Another change for every B sets gap too. The board shows one of them';
    expect(reachNotes(a, [a, b], never)).toEqual(['Changes every B', said]);
    expect(reachNotes(b, [a, b], never)).toEqual(['Changes every B', said]);
    // Done with, the same value, another property, or kept to one: no two values for the board to choose from.
    expect(reachNotes(a, [a, b], (t) => t === b)).toEqual(['Changes every B']);
    expect(reachNotes(a, [a, mk('b', 'every', { gap: ['2px', '8px'] })], never)).toEqual(['Changes every B']);
    expect(reachNotes(a, [a, mk('b', 'every', { width: ['2px', '4px'] })], never)).toEqual(['Changes every B']);
    expect(reachNotes(a, [a, mk('b', 'one', { gap: ['2px', '4px'] })], never)).toEqual(['Changes every B']);
  });

  it('says where only the first of them are previewed', () => {
    const t = mk('a', 'every', { gap: ['1px', '8px'] });
    expect(reachNotes(t, [t], never, true)).toEqual(['Changes every B', 'Previewed on the first 500 of a page only']);
    expect(reachNotes(t, [t], () => true, true)).toEqual(['Changes every B']);
  });

  it('names what one keeps while another change goes to every one', () => {
    const t = mk('a', 'one', { gap: ['1px', '1px'], width: ['2px', '3px'] });
    expect(reachNotes(t, [t], never)).toEqual(['Changes only where this one is used', 'Keeps its own gap']);
  });

  it('is nothing of an edit of no component', () => {
    const { componentReach: _, ...edit } = mk('a', 'one', {}).edit as never as Record<string, unknown>;
    expect(reachNotes({ ...mk('a', 'one', {}), edit } as unknown as TrackedEdit, [], never)).toEqual([]);
  });
});
