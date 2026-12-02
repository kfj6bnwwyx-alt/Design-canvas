// @vitest-environment happy-dom
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import type { DocInfo } from '../shared/docs.ts';
import { heldDoc, heldDocSlugs, holdDoc, releaseDoc, restoreHeldDocs, setHeldDocsProject } from './heldDocs.ts';

const info = (slug: string, text: string) => ({ slug, text, title: slug, about: [], updatedAt: '' }) as DocInfo;

beforeEach(() => setHeldDocsProject('aaaa'));
afterEach(() => localStorage.clear());

describe('typing held in browser storage', () => {
  it('holds, reads back and lets go of a document’s typing, ignoring what is not one', () => {
    holdDoc('brief', { text: 'Mine', base: 'Old' });
    expect(heldDoc('brief')).toEqual({ text: 'Mine', base: 'Old' });
    expect(heldDocSlugs()).toEqual(['brief']);
    localStorage.setItem('canvas:doc-draft:aaaa:other', '{"text":1}');
    expect(heldDoc('other')).toBeNull();
    releaseDoc('brief');
    expect(heldDoc('brief')).toBeNull();
  });

  it('on the next load saves typing over the file it was typed on, and lets go of what already landed', async () => {
    holdDoc('brief', { text: 'Mine', base: 'Old' });
    holdDoc('landed', { text: 'Same', base: 'Before' });
    holdDoc('changed', { text: 'Mine', base: 'Old' });
    holdDoc('gone', { text: 'Mine', base: 'Old' });
    const save = vi.fn(async (slug: string, text: string) => info(slug, text));
    await restoreHeldDocs([info('brief', 'Old'), info('landed', 'Same'), info('changed', 'Theirs')], save);
    expect(save).toHaveBeenCalledTimes(1);
    expect(save).toHaveBeenCalledWith('brief', 'Mine');
    expect(heldDocSlugs().sort()).toEqual(['changed', 'gone']);
  });

  it('keeps one project’s typing out of another’s, even for a file of the same name and text', async () => {
    holdDoc('untitled', { text: 'Project A typing', base: 'Same template' });
    setHeldDocsProject('bbbb');
    expect(heldDoc('untitled')).toBeNull();
    expect(heldDocSlugs()).toEqual([]);
    const save = vi.fn(async (slug: string, text: string) => info(slug, text));
    await restoreHeldDocs([info('untitled', 'Same template')], save);
    expect(save).not.toHaveBeenCalled();
    // Stored under one project's key but saying another's: not trusted either.
    localStorage.setItem('canvas:doc-draft:bbbb:x', JSON.stringify({ project: 'aaaa', text: 'a', base: 'b' }));
    expect(heldDoc('x')).toBeNull();
    setHeldDocsProject('aaaa');
    expect(heldDoc('untitled')?.text).toBe('Project A typing');
  });

  it('holds nothing and offers nothing until it knows the project', () => {
    setHeldDocsProject(null);
    holdDoc('brief', { text: 'Mine', base: 'Old' });
    expect(heldDoc('brief')).toBeNull();
    expect(localStorage.length).toBe(0);
  });
});
