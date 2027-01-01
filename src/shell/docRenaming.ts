// Naming a document's file after its title (SPEC.md phase 9): the server renames the file, and then everything on the
// board that names it follows, including undo's history.

import { useCallback, useEffect } from 'react';
import type { Board } from '../model/board.ts';
import { withDocRenamed } from '../model/boardChanges.ts';
import type { DocInfo } from '../shared/docs.ts';
import { createDocWith, renameDocFile } from './docFiles.ts';
import { letGoOfTyping, moveTyping } from './docTyping.ts';
import type { DocsApi } from './useDocs.ts';
import { useLatest } from './useLatest.ts';
import type { Snapshot } from './useUndo.ts';

/**
 * Rename a document's file after `title`. Resolves to the name it has now, or null if the server refused. With
 * `asNew`, the file has gone elsewhere (renamed or removed in another tab): a new document is made with that text, and
 * the cards that showed the old name show it instead. With `typing`, the file is written with it as it's renamed, in
 * one request, so a tab that closes at that moment keeps both.
 */
export type RenameDoc = (slug: string, title: string, asNew?: string, typing?: string) => Promise<string | null>;

/** A rename the `docs` event showed, made somewhere else. A new object each time, so each is followed once. */
export interface DocMove {
  from: string;
  to: string;
}

export interface RenameDeps {
  rename: (slug: string, title: string, typing?: string) => Promise<DocInfo | null>;
  /** A new document titled `title` holding `text`, taking the cards of `replaces`, whose file is gone. */
  recreate: (title: string, text: string, replaces: string) => Promise<DocInfo | null>;
  /** The documents' list: the old name gone, the new one in. */
  renamed: (from: string, doc: DocInfo) => void;
  rewriteHistory: (change: (s: Snapshot) => Snapshot) => void;
  renameCards: (from: string, to: string) => void;
  /** The server refused or couldn't be reached: say so to the person. */
  failed: (message: string) => void;
}

/** Said when a document's file keeps its old name: the title the person typed is theirs, and is saved with the text. */
export const RENAME_FAILED = "Couldn't rename the document's file after its new title, so it keeps its old file name.";
/** Said when typing whose file went elsewhere could not be saved as a new document. */
export const RECREATE_FAILED = "Couldn't save what you typed as a new document.";

/**
 * The file's new name isn't something undo can take back, so every step of the history follows it before the cards
 * do: undo and redo never point a card at a name that's gone, and the rename is no step of its own.
 */
export const docRenamer =
  (d: RenameDeps): RenameDoc =>
  async (slug, title, asNew, typing) => {
    const made = asNew === undefined ? d.rename(slug, title, typing) : d.recreate(title, asNew, slug);
    const doc = await made.catch(() => null);
    if (!doc) {
      d.failed(asNew === undefined ? RENAME_FAILED : RECREATE_FAILED);
      return null;
    }
    if (doc.slug === slug) return slug;
    d.renamed(slug, doc);
    followRename(d, slug, doc.slug);
    return doc.slug;
  };

/** The history, then the cards, showing a document's file under its new name, and what's typed in it with them. */
export function followRename(d: Pick<RenameDeps, 'rewriteHistory' | 'renameCards'>, from: string, to: string) {
  d.rewriteHistory((s) => ({ ...s, board: withDocRenamed(s.board, from, to) }));
  d.renameCards(from, to);
  moveTyping(from, to);
}

/**
 * Unsaved typing is let go of with its document: once there is no such file and no card to open it from. With a card,
 * it can still be opened, and saved as a new document.
 */
export function useTypingLetGo(docs: Pick<DocsApi, 'bySlug' | 'loaded'>, board: Pick<Board, 'docs'> | null) {
  const { bySlug, loaded } = docs;
  useEffect(() => {
    if (!loaded || !board) return;
    const cards = new Set(board.docs?.map((c) => c.slug));
    letGoOfTyping((slug) => Object.hasOwn(bySlug, slug) || cards.has(slug));
  }, [bySlug, loaded, board]);
}

/**
 * `docRenamer` with the server's routes, stable across renders. With `moved` (`useDocs`), a rename made in another
 * tab or by hand is followed here too, so a card and an open editor go on to the new name rather than saying the file
 * is missing. With `during`, the event stream's word on the documents waits for a rename of this tab's own to be
 * followed (`eventHold.ts`), so a card never looks for the old name after the file has moved.
 */
export function useDocRenaming(
  deps: Omit<RenameDeps, 'rename' | 'recreate'> & {
    moved?: DocMove | null;
    during?: <T>(work: Promise<T>) => Promise<T>;
  },
): RenameDoc {
  const latest = useLatest(deps);
  const { moved } = deps;
  useEffect(() => {
    if (moved) followRename(latest.current, moved.from, moved.to);
  }, [moved, latest]);
  return useCallback(
    (slug, title, asNew, typing) => {
      const hold = latest.current.during ?? ((work) => work);
      return hold(
        docRenamer({
          rename: (s, t, w) => renameDocFile(s, t, w),
          recreate: (t, text, replaces) => createDocWith(t, text, replaces),
          renamed: (from, doc) => latest.current.renamed(from, doc),
          rewriteHistory: (change) => latest.current.rewriteHistory(change),
          renameCards: (from, to) => latest.current.renameCards(from, to),
          failed: (message) => latest.current.failed(message),
        })(slug, title, asNew, typing),
      );
    },
    [latest],
  );
}
