import { describe, expect, it } from 'vitest';
import { withEditsCarried } from './carriedEdits.ts';
import { ctx, el, same } from './editFixtures.ts';
import { editPagesFor } from './editPages.ts';
import { recordChange, type TrackedEdit } from './edits.ts';
import { mergeEdits } from './editsMerge.ts';

const pages = editPagesFor({ paths: ['/orders/new'], patterns: ['/orders/:id'] });

/** One browser's edit of the header on an order's page, whose text is that order's. */
const madeOn = (page: string, prop: string, to: string, tag: string, html = `<div class="header">${page}</div>`) => {
  const c = ctx();
  const at = { ...el(tag), selector: '.card > .header', page, html, text: page };
  return recordChange([], at, prop, same('10px', to), same('10px', to), {
    ...c,
    idFor: () => `e_${tag}_01`,
  });
};
const read = (list: TrackedEdit[]) =>
  list.map((t) => [t.edit.id, t.edit.element?.page, ...t.edit.changes.map((c) => `${c.prop}:${c.to}`)]);

describe("two browsers' edits of one element on two addresses of a route", () => {
  const theirs = madeOn('/orders/1', 'gap', '20px', 'one');
  const mine = madeOn('/orders/2', 'width', '30px', 'two');

  it("become one, under the project's id and at the address that one was made on", () => {
    const merged = mergeEdits([], mine, theirs, { pages });
    expect(read(merged)).toEqual([['e_one_01', '/orders/1', 'gap:20px', 'width:30px']]);
    expect(merged[0]).toMatchObject({ elementId: 'one', edit: { element: { text: '/orders/1' } } });
  });

  it('stay two where the routes are not known, on a page of its own, or on an element of another kind', () => {
    expect(mergeEdits([], mine, theirs)).toHaveLength(2);
    expect(mergeEdits([], madeOn('/orders/new', 'width', '30px', 'two'), theirs, { pages })).toHaveLength(2);
    const other = madeOn('/orders/2', 'width', '30px', 'two', '<div class="footer">x</div>');
    expect(mergeEdits([], other, theirs, { pages })).toHaveLength(2);
  });

  it('keep the sent one’s id, whichever browser sent it, and stay two when both were', () => {
    for (const sent of ['e_one_01', 'e_two_01']) {
      const merged = mergeEdits([], mine, theirs, { pages, isSent: (id) => id === sent });
      expect(read(merged).map(([id, page]) => [id, page])).toEqual([[sent, '/orders/1']]);
      expect(merged[0].edit.changes).toHaveLength(2);
    }
    expect(mergeEdits([], mine, theirs, { pages, isSent: () => true })).toHaveLength(2);
  });

  it('joins the one on its very own page first', () => {
    const both = [...theirs, ...madeOn('/orders/2', 'height', '5px', 'three')];
    expect(read(mergeEdits([], mine, both, { pages }))).toEqual([
      ['e_one_01', '/orders/1', 'gap:20px'],
      ['e_three_01', '/orders/2', 'height:5px', 'width:30px'],
    ]);
  });

  it('are one in every step of undo too', () => {
    const before = madeOn('/orders/2', 'width', '30px', 'two');
    const earlier = madeOn('/orders/2', 'width', '15px', 'two');
    const after = mergeEdits([], before, theirs, { pages });
    const step = (edits: TrackedEdit[]) => ({ edits });
    const h = { past: [step(earlier)], present: step(before), future: [] };
    const [past] = withEditsCarried({ before, after, pages, n: 1 })(h).past;
    // As for two on one page: once joined, the value they joined with stands in every step.
    expect(read(past.edits)).toEqual([['e_one_01', '/orders/1', 'gap:20px', 'width:30px']]);
  });
});
