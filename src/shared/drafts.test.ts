import { describe, expect, it } from 'vitest';
import { changedDraftPages, draftFile, draftPage, draftSlug, slugify } from './drafts.ts';

describe('changedDraftPages', () => {
  it('keeps the draft pages an event names', () => {
    expect(changedDraftPages({ pages: ['/__canvas-draft/plan', '/__canvas-draft/b'] })).toEqual([
      '/__canvas-draft/plan',
      '/__canvas-draft/b',
    ]);
  });

  it('drops what is not a draft page, and anything that is not a list', () => {
    expect(
      changedDraftPages({ pages: ['/', 'https://x.dev/__canvas-draft/a', 4, null, '/__canvas-draft/A B'] }),
    ).toEqual([]);
    expect(changedDraftPages({ pages: 'x' })).toEqual([]);
    expect(changedDraftPages(null)).toEqual([]);
    expect(changedDraftPages(undefined)).toEqual([]);
  });
});

describe('slugify', () => {
  it('makes a file name from a name', () => {
    expect(slugify('Checkout')).toBe('checkout');
    expect(slugify('  New pricing page! ')).toBe('new-pricing-page');
    expect(slugify('Café menu')).toBe('cafe-menu');
  });

  it('gives up when nothing is usable', () => {
    expect(slugify('')).toBeNull();
    expect(slugify('!!!')).toBeNull();
    expect(slugify('日本語')).toBeNull();
  });

  it('stays short, and never ends on a dash', () => {
    const slug = slugify(`${'a'.repeat(59)} b`) as string;
    expect(slug).toBe('a'.repeat(59));
  });
});

describe('draftSlug', () => {
  it('reads the draft a page shows', () => {
    expect(draftSlug(draftPage('checkout'))).toBe('checkout');
    expect(draftSlug('/__canvas-draft/checkout?x=1#top')).toBe('checkout');
    expect(draftFile('checkout')).toBe('.canvas/drafts/checkout.html');
  });

  it('refuses anything else, including ways out of the folder', () => {
    for (const page of [
      '/checkout',
      '/__canvas-draft/',
      '/__canvas-draft/../secret',
      '/__canvas-draft/a/b',
      '/__canvas-draft/A',
    ]) {
      expect(draftSlug(page)).toBeNull();
    }
    expect(draftSlug('/__canvas-draft/..%2Fsecret')).toBeNull();
  });
});
