import { useRef, useState } from 'react';
import { draftPage, draftSlug } from '../shared/drafts.ts';
import { typedText, withContent } from './draftDocument.ts';
import { readDraft, restoreDrafts, writeDraft } from './draftFiles.ts';

export interface TextChange {
  path: number[];
  text: string;
  html: string;
}

export interface DraftTextApi {
  /** The text of each draft changed here, as of the last change: part of what undo puts back. */
  drafts: Record<string, string>;
  commit: (frameId: string, page: string, change: TextChange) => Promise<void>;
  /** A draft takes on a whole new page: the winning option. Undo brings back what it said. */
  replace: (slug: string, html: string) => Promise<void>;
  /** Put drafts back as they were in a snapshot; rejects if one couldn't be. See restoreDrafts. */
  restore: (to: Record<string, string>, from: Record<string, string>) => Promise<void>;
  read: (slug: string) => Promise<string | null>;
}

/**
 * Changes people make to a draft's text on the canvas, written straight to its file. `reload` shows a draft's file
 * again in the screens on it, except one that already shows the change. `typedLost` is told the text of a change the
 * file had no place for.
 */
export function useDraftText(
  reload: (page: string, except?: string) => void,
  typedLost: (typed: string) => void = () => undefined,
): DraftTextApi {
  // The text of each draft changed here, as of the last change: part of what undo puts back.
  const [drafts, setDrafts] = useState<Record<string, string>>({});
  // Each one's file before the first change, which is what undoing that change goes back to.
  const originals = useRef(new Map<string, string>());

  const commit = async (frameId: string, page: string, change: TextChange) => {
    const slug = draftSlug(page);
    const source = slug && (await readDraft(slug));
    const next = source && withContent(source, change.path, change.text, change.html);
    if (!slug || !source || !next || !(await writeDraft(slug, next))) {
      // Nowhere to put it, so show what the file really says rather than a change that won't last, and give back what
      // was typed: it's never dropped without a word.
      typedLost(typedText(change.html));
      reload(page);
      return;
    }
    if (!originals.current.has(slug)) originals.current.set(slug, source);
    setDrafts((all) => ({ ...all, [slug]: next }));
    reload(page, frameId);
  };

  /** A draft takes on a whole new page: the winning option. Undo brings back what it said. */
  const replace = async (slug: string, html: string) => {
    const source = await readDraft(slug);
    if (source === null || !(await writeDraft(slug, html))) return;
    if (!originals.current.has(slug)) originals.current.set(slug, source);
    setDrafts((all) => ({ ...all, [slug]: html }));
    reload(draftPage(slug));
  };

  /** Put drafts back as they were in a snapshot; rejects if one couldn't be. See restoreDrafts. */
  const restore = (to: Record<string, string>, from: Record<string, string>) => {
    setDrafts(to);
    return restoreDrafts({ to, from, originals: originals.current, read: readDraft, write: writeDraft, reload });
  };

  return { drafts, commit, replace, restore, read: readDraft };
}
