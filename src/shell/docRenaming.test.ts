// @vitest-environment happy-dom
import { describe, expect, it, vi } from 'vitest';
import type { Board } from '../model/board.ts';
import type { DocInfo } from '../shared/docs.ts';
import { startDraft, typed } from './docDraft.ts';
import { docRenamer, followRename, RECREATE_FAILED, RENAME_FAILED, useTypingLetGo } from './docRenaming.ts';
import { keepTyping, keptTyping } from './docTyping.ts';
import { renderHook } from './testRender.ts';
import type { Snapshot } from './useUndo.ts';

const info = (slug: string) => ({ slug, title: 'Pricing brief', about: [], text: '', updatedAt: '1' }) as DocInfo;
const board = (slug: string) =>
  ({ frames: [], notes: [], connectors: [], docs: [{ id: 'd', slug, x: 0, y: 0, width: 400 }] }) as unknown as Board;

function setup(answer: DocInfo | null) {
  const calls: string[] = [];
  const snapshots: Snapshot[] = [{ board: board('untitled'), edits: [], drafts: {} }];
  const deps = {
    rename: vi.fn(async () => answer),
    recreate: vi.fn(async () => answer),
    renamed: vi.fn(() => calls.push('renamed')),
    rewriteHistory: vi.fn((change: (s: Snapshot) => Snapshot) => {
      calls.push('history');
      snapshots[0] = change(snapshots[0]);
    }),
    renameCards: vi.fn(() => calls.push('cards')),
    failed: vi.fn(),
  };
  return { deps, calls, snapshots, rename: docRenamer(deps) };
}

describe('docRenamer', () => {
  it('renames the file, then the history, then the cards, so the change is no step of its own to undo', async () => {
    const { deps, calls, snapshots, rename } = setup(info('pricing-brief'));
    expect(await rename('untitled', 'Pricing brief')).toBe('pricing-brief');
    expect(deps.rename).toHaveBeenCalledWith('untitled', 'Pricing brief', undefined);
    expect(deps.renamed).toHaveBeenCalledWith('untitled', info('pricing-brief'));
    expect(calls).toEqual(['renamed', 'history', 'cards']);
    expect(snapshots[0].board.docs?.[0].slug).toBe('pricing-brief');
    expect(deps.renameCards).toHaveBeenCalledWith('untitled', 'pricing-brief');
  });

  it('sends the typing along with the rename, for the server to write first', async () => {
    const { deps, rename } = setup(info('pricing-brief'));
    await rename('untitled', 'Pricing brief', undefined, 'Typed');
    expect(deps.rename).toHaveBeenCalledWith('untitled', 'Pricing brief', 'Typed');
  });

  it('changes nothing when the name stays, or the server refuses', async () => {
    const same = setup(info('untitled'));
    expect(await same.rename('untitled', 'Untitled')).toBe('untitled');
    expect(same.calls).toEqual([]);
    const refused = setup(null);
    expect(await refused.rename('untitled', 'X')).toBeNull();
    expect(refused.calls).toEqual([]);
    expect(same.deps.failed).not.toHaveBeenCalled();
    expect(refused.deps.failed).toHaveBeenCalledWith(RENAME_FAILED);
  });

  it('says so when the server cannot be reached, as it does when it refuses', async () => {
    const { deps, rename } = setup(info('x'));
    deps.rename.mockRejectedValueOnce(new Error('offline'));
    expect(await rename('untitled', 'X')).toBeNull();
    expect(deps.failed).toHaveBeenCalledWith(RENAME_FAILED);
  });

  it('says what could not be done when typing could not be saved as a new document', async () => {
    const { deps, rename } = setup(null);
    expect(await rename('untitled', 'X', 'Kept text')).toBeNull();
    expect(deps.failed).toHaveBeenCalledWith(RECREATE_FAILED);
  });

  it('saves typing whose file went elsewhere as a new document, and the cards follow it', async () => {
    const { deps, calls, rename } = setup(info('pricing-brief-2'));
    expect(await rename('untitled', 'Pricing brief', 'Kept text')).toBe('pricing-brief-2');
    expect(deps.rename).not.toHaveBeenCalled();
    expect(deps.recreate).toHaveBeenCalledWith('Pricing brief', 'Kept text', 'untitled');
    expect(calls).toEqual(['renamed', 'history', 'cards']);
  });

  it('follows a rename made in another tab the same way', () => {
    const { deps, calls, snapshots } = setup(null);
    followRename(deps, 'untitled', 'plan');
    expect(calls).toEqual(['history', 'cards']);
    expect(snapshots[0].board.docs?.[0].slug).toBe('plan');
  });
});

describe('useTypingLetGo', () => {
  it('lets go of what was typed in a document once it has no file and no card, and not before the list is read', () => {
    const file = { slug: 'brief', from: '', renaming: null, gone: false };
    keepTyping({ draft: typed(startDraft('Hello'), { body: 'Mine' }), file, failed: true, show: null });
    const there = { brief: info('brief') };
    let docs = { bySlug: {} as Record<string, DocInfo>, loaded: false };
    let on: Board | null = null;
    const { rerender } = renderHook(() => useTypingLetGo(docs, on));
    on = board('other');
    rerender();
    docs = { bySlug: there, loaded: true };
    rerender();
    on = board('brief');
    docs = { bySlug: {}, loaded: true };
    rerender();
    expect(keptTyping('brief')?.draft?.body).toBe('Mine');
    on = board('other');
    rerender();
    expect(keptTyping('brief')).toBeUndefined();
  });
});
