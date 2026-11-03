import fs from 'node:fs/promises';
import os from 'node:os';
import path from 'node:path';
import { afterEach, beforeEach, describe, expect, it } from 'vitest';
import { DraftFiles, type PromoteDeps, promoteDraft } from './drafts.ts';

let root: string;
let drafts: DraftFiles;

beforeEach(async () => {
  root = await fs.mkdtemp(path.join(os.tmpdir(), 'canvas-drafts-'));
  drafts = new DraftFiles(root);
});

afterEach(() => fs.rm(root, { recursive: true, force: true }));

describe('DraftFiles', () => {
  it('writes nothing until there is a draft', async () => {
    expect(await drafts.list()).toEqual([]);
    expect(await drafts.read('checkout')).toBeNull();
    await expect(fs.access(path.join(root, '.canvas'))).rejects.toThrow();
  });

  it('keeps drafts in .canvas/drafts, and replaces one of the same name', async () => {
    expect(await drafts.write('checkout', '<p>one</p>')).toBe('.canvas/drafts/checkout.html');
    await drafts.write('checkout', '<p>two</p>');
    expect(await drafts.read('checkout')).toBe('<p>two</p>');
    expect(await drafts.list()).toEqual(['checkout']);
    await drafts.remove('checkout');
    expect(await drafts.list()).toEqual([]);
  });

  it('gives each blank draft its own name, and escapes what it shows', async () => {
    expect(await drafts.createBlank()).toEqual({ slug: 'new-draft', name: 'New draft' });
    expect(await drafts.createBlank()).toEqual({ slug: 'new-draft-2', name: 'New draft 2' });
    const { slug } = await drafts.createBlank('<b>Plans</b>');
    expect(await drafts.read(slug)).toContain('&#60;b&#62;Plans');
  });
});

describe('promoteDraft', () => {
  const deps = (over: Partial<PromoteDeps> = {}) => {
    const calls: string[] = [];
    const all: PromoteDeps = {
      drafts,
      canvasOpen: () => true,
      pageServed: async () => true,
      moveThreads: async (from, to) => void calls.push(`threads ${from} ${to}`),
      swapPage: (from, to) => void calls.push(`swap ${from} ${to}`),
      ...over,
    };
    return { all, calls };
  };

  it('moves the threads and screens to the built page, then drops the draft', async () => {
    await drafts.write('checkout', '<p>hi</p>');
    const { all, calls } = deps();
    expect(await promoteDraft(all, 'checkout', '/checkout')).toBeNull();
    expect(calls).toEqual(['threads /__canvas-draft/checkout /checkout', 'swap /__canvas-draft/checkout /checkout']);
    expect(await drafts.list()).toEqual([]);
  });

  it('changes nothing when it can not be done', async () => {
    await drafts.write('checkout', '<p>hi</p>');
    for (const over of [{ canvasOpen: () => false }, { pageServed: async () => false }]) {
      const { all, calls } = deps(over);
      expect(await promoteDraft(all, 'checkout', '/checkout')).toBeTruthy();
      expect(calls).toEqual([]);
    }
    expect(await promoteDraft(deps().all, 'nothing', '/checkout')).toContain('no draft');
    expect(await drafts.list()).toEqual(['checkout']);
  });
});
