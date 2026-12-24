import { describe, expect, it } from 'vitest';
import { HiddenCopies } from './hiddenCopies.ts';

const card = (slug: string, hiddenFromAI?: boolean) => ({ id: slug, slug, ...(hiddenFromAI && { hiddenFromAI }) });

describe('HiddenCopies', () => {
  it('hides a copy the saved board has no card for, before its card is saved and after it is taken off', () => {
    const copies = new HiddenCopies();
    copies.add('plan-copy');
    expect([...copies.hiddenWith({ docs: [card('plan', true)] })]).toEqual(['plan', 'plan-copy']);
    expect([...copies.hiddenWith(null)]).toEqual(['plan-copy']);
  });

  it('goes by the copy’s card once there is one', () => {
    const copies = new HiddenCopies();
    copies.add('plan-copy');
    expect([...copies.hiddenWith({ docs: [card('plan-copy', true)] })]).toEqual(['plan-copy']);
    expect(copies.hiddenWith({ docs: [card('plan-copy')] }).size).toBe(0);
  });

  it('follows a copy whose file is renamed', () => {
    const copies = new HiddenCopies();
    copies.add('plan-copy');
    copies.renamed('plan-copy', 'other');
    copies.renamed('never-copied', 'x');
    expect([...copies.hiddenWith(null)]).toEqual(['other']);
  });

  it('is the saved board’s word alone with no copies', () => {
    expect([...new HiddenCopies().hiddenWith({ docs: [card('a', true), card('b')] })]).toEqual(['a']);
  });
});
