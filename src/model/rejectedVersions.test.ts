import { describe, expect, it } from 'vitest';
import { ctx, el, same } from './editFixtures.ts';
import { recordChange } from './edits.ts';
import { MAX_REJECTED, rejectedFor, withRejected } from './rejectedVersions.ts';

function edits() {
  const c = ctx();
  const original = recordChange([], el('a'), 'gap', same('0px', '4px'), same('0px', '4px'), c, null, '', '');
  return recordChange(
    original,
    { ...el('a'), id: 'a-in-variant' },
    'gap',
    same('0px', '8px'),
    same('0px', '8px'),
    c,
    null,
    'v1',
    'v1',
  );
}

describe('rejectedFor', () => {
  it('names each version that was not chosen, with what it changed', () => {
    const [original, variant] = edits();
    const list = [{ ...original, notChosen: true as const }, variant];
    expect(rejectedFor(list, '/', () => 'Roomy')).toEqual([
      { variant: 'Original', selector: '.card > .header', changes: original.edit.changes },
    ]);
    const other = [original, { ...variant, notChosen: true as const }];
    expect(rejectedFor(other, '/', () => 'Roomy')).toEqual([
      { variant: 'Roomy', selector: '.card > .header', changes: variant.edit.changes },
    ]);
  });

  it('falls back to a plain name when the variant has gone', () => {
    const [, variant] = edits();
    expect(rejectedFor([{ ...variant, notChosen: true }], '/', () => undefined)[0].variant).toBe('Variant');
  });

  it('is only of the page being sent, and never what was chosen', () => {
    const [original, variant] = edits();
    expect(rejectedFor([original, variant], '/', () => 'Roomy')).toEqual([]);
    expect(rejectedFor([{ ...original, notChosen: true }], '/elsewhere', () => 'Roomy')).toEqual([]);
  });

  it('keeps to a limit', () => {
    const [original] = edits();
    const many = Array.from({ length: MAX_REJECTED + 5 }, () => ({ ...original, notChosen: true as const }));
    expect(rejectedFor(many, '/', () => undefined)).toHaveLength(MAX_REJECTED);
  });
});

describe('withRejected', () => {
  it('attaches them to each edit, and leaves the payload alone when there are none', () => {
    const [original] = edits();
    const rejected = [{ variant: 'Roomy', selector: '.x', changes: original.edit.changes }];
    expect(withRejected([original.edit], rejected)[0].rejected).toEqual(rejected);
    expect(withRejected([original.edit], [])).toEqual([original.edit]);
  });
});
