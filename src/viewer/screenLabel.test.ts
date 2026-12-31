import { describe, expect, it } from 'vitest';
import { screenLabel } from './screenLabel.ts';

const frame = { id: 'f_one', path: '/pricing', device: 'Laptop', x: 0, y: 0 };
const size = { width: 1440.4, height: 900 };

describe('screenLabel', () => {
  it('names a screen by its device and shows its page and size', () => {
    expect(screenLabel(frame, undefined, size)).toEqual({
      name: 'Laptop',
      isVariant: false,
      path: '/pricing',
      tags: [],
      note: null,
      size: '1440×900',
    });
  });

  it('prefers a name people gave, and a variant’s own', () => {
    expect(screenLabel({ ...frame, name: ' Pricing ' }, undefined, size).name).toBe('Pricing');
    const variant = screenLabel({ ...frame, variant: { name: 'Variant A', of: 'f_two' } }, undefined, size);
    expect(variant).toMatchObject({ name: 'Variant A', isVariant: true });
  });

  it('numbers a screen that reads as another does', () => {
    expect(screenLabel(frame, undefined, size, 2).name).toBe('Laptop (2)');
  });

  it('tags a draft, and hides its path', () => {
    const label = screenLabel(frame, { kind: 'draft', file: 'drafts/home.html' }, size);
    expect(label.tags).toEqual([{ kind: 'draft', text: 'Draft' }]);
    expect(label.path).toBeNull();
  });

  it('tags a ready screen', () => {
    expect(screenLabel({ ...frame, ready: true }, { kind: 'live', url: 'https://example.com/' }, size).tags).toEqual([
      { kind: 'ready', text: 'Ready' },
    ]);
  });

  it('does not call an option of a draft a draft', () => {
    const label = screenLabel({ ...frame, optionOf: 'f_two' }, { kind: 'draft', file: 'drafts/home.html' }, size);
    expect(label.tags).toEqual([]);
  });

  it('carries the publisher’s note on how the screen differs, with a short tag for it', () => {
    const note = 'Shows the page without this variant’s edits: they’re previews in the canvas, not published.';
    const live = { kind: 'live' as const, url: 'https://example.com/', note };
    const variant = screenLabel({ ...frame, variant: { name: 'Roomy', of: 'f_two' } }, live, size);
    expect(variant.note).toEqual({ tag: 'Unedited', text: note });
    expect(screenLabel(frame, { kind: 'none', why: 'x', note: 'Something else' }, size).note).toEqual({
      tag: 'Note',
      text: 'Something else',
    });
  });
});
