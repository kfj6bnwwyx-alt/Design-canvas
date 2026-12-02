// Naming a document's file after its title (SPEC.md phase 9): the server renames the file, and then everything on the
// board that names it follows, including undo's history.

import { useCallback, useEffect } from 'react';
import type { DocInfo } from '../shared/docs.ts';
import { withDocRenamed } from './boardChanges.ts';
import { createDocWith, renameDocFile } from './docFiles.ts';
import { useLatest } from './useLatest.ts';
import type { Snapshot } from './useUndo.ts';

/**
 * Rename a document's file after `title`. Resolves to the name it has now, or null if the server refused. With
 * `asNew`, the file has gone elsewhere (renamed or removed in another tab): a new document is made with that text, and
 * the cards that showed the old name show it instead.
 */
export type RenameDoc = (slug: string, title: string, asNew?: string) => Promise<string | null>;

/** A rename the `docs` event showed, made somewhere else. A new object each time, so each is followed once. */
export interface DocMove {
  from: string;
  to: string;
}

export interface RenameDeps {
  rename: (slug: string, title: string) => Promise<DocInfo | null>;
  /** A new document titled `title` holding `text`, taking the cards of `replaces`, whose file is gone. */
  recreate: (title: string, text: string, replaces: string) => Promise<DocInfo | null>;
  /** The documents' list: the old name gone, the new one in. */
  renamed: (from: string, doc: DocInfo) => void;
  rewriteHistory: (change: (s: Snapshot) => Snapshot) => void;
  renameCards: (from: string, to: string) => void;
}

/**
 * The file's new name isn't something undo can take back, so every step of the history follows it before the cards
 * do: undo and redo never point a card at a name that's gone, and the rename is no step of its own.
 */
export const docRenamer =
  (d: RenameDeps): RenameDoc =>
  async (slug, title, asNew) => {
    const made = asNew === undefined ? d.rename(slug, title) : d.recreate(title, asNew, slug);
    const doc = await made.catch(() => null);
    if (!doc) return null;
    if (doc.slug === slug) return slug;
    d.renamed(slug, doc);
    followRename(d, slug, doc.slug);
    return doc.slug;
  };

/** The history, then the cards, showing a document's file under its new name. */
export function followRename(d: Pick<RenameDeps, 'rewriteHistory' | 'renameCards'>, from: string, to: string) {
  d.rewriteHistory((s) => ({ ...s, board: withDocRenamed(s.board, from, to) }));
  d.renameCards(from, to);
}

/**
 * `docRenamer` with the server's routes, stable across renders. With `moved` (`useDocs`), a rename made in another
 * tab or by hand is followed here too, so a card and an open editor go on to the new name rather than saying the file
 * is missing.
 */
export function useDocRenaming(deps: Omit<RenameDeps, 'rename' | 'recreate'> & { moved?: DocMove | null }): RenameDoc {
  const latest = useLatest(deps);
  const { moved } = deps;
  useEffect(() => {
    if (moved) followRename(latest.current, moved.from, moved.to);
  }, [moved, latest]);
  return useCallback(
    (slug, title, asNew) =>
      docRenamer({
        rename: (s, t) => renameDocFile(s, t),
        recreate: (t, text, replaces) => createDocWith(t, text, replaces),
        renamed: (from, doc) => latest.current.renamed(from, doc),
        rewriteHistory: (change) => latest.current.rewriteHistory(change),
        renameCards: (from, to) => latest.current.renameCards(from, to),
      })(slug, title, asNew),
    [latest],
  );
}
