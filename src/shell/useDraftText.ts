import { useRef, useState } from 'react';
import { draftSlug } from '../shared/drafts.ts';
import { withContent } from './draftDocument.ts';

const api = (slug: string) => `/__canvas/api/drafts/${slug}`;

const readDraft = async (slug: string): Promise<string | null> => {
  const res = await fetch(api(slug));
  return res.ok ? ((await res.json()) as { html: string }).html : null;
};

const writeDraft = async (slug: string, html: string): Promise<boolean> => {
  const res = await fetch(api(slug), {
    method: 'PUT',
    headers: { 'content-type': 'application/json' },
    body: JSON.stringify({ html }),
  });
  return res.ok;
};

export interface TextChange {
  path: number[];
  text: string;
  html: string;
}

/**
 * Changes people make to a draft's text on the canvas, written straight to its file. `reload` shows a draft's file
 * again in the screens on it, except one that already shows the change.
 */
export function useDraftText(reload: (page: string, except?: string) => void) {
  // The text of each draft changed here, as of the last change: part of what undo puts back.
  const [drafts, setDrafts] = useState<Record<string, string>>({});
  // Each one's file before the first change, which is what undoing that change goes back to.
  const originals = useRef(new Map<string, string>());

  const commit = async (frameId: string, page: string, change: TextChange) => {
    const slug = draftSlug(page);
    const source = slug && (await readDraft(slug));
    const next = source && withContent(source, change.path, change.text, change.html);
    if (!slug || !source || !next || !(await writeDraft(slug, next))) {
      // Nowhere to put it, so show what the file really says rather than a change that won't last.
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
    reload(`/__canvas-draft/${slug}`);
  };

  /** Put drafts back as they were in a snapshot. One changed since by something else, like Claude, keeps that change. */
  const restore = async (to: Record<string, string>, from: Record<string, string>) => {
    setDrafts(to);
    for (const slug of new Set([...Object.keys(to), ...Object.keys(from)])) {
      const original = originals.current.get(slug);
      const wanted = to[slug] ?? original;
      const was = from[slug] ?? original;
      if (wanted === undefined || wanted === was || (await readDraft(slug)) !== was) continue;
      if (await writeDraft(slug, wanted)) reload(`/__canvas-draft/${slug}`);
    }
  };

  return { drafts, commit, replace, restore, read: readDraft };
}
