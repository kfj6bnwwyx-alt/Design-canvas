import { describe, expect, it } from 'vitest';
import { changedDraftPages, draftFile, draftPage, draftSlug, fileSlug, slugify } from './drafts.ts';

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

describe('fileSlug', () => {
  it('is the draft a file name is for, and only one the canvas would show', () => {
    expect(fileSlug('new-pricing-2.html')).toBe('new-pricing-2');
    for (const name of ['x.HTML', 'X.html', 'x.html.ts', 'x.test.html', 'x?.html', 'x#y.html', '-x.html', '.html', 'x'])
      expect(fileSlug(name), name).toBeNull();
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
