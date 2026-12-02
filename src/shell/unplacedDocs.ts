// The project's documents that have no card on the board: a file Claude wrote, one put in `.canvas/docs/` by hand or
// pulled with git, or one whose card was removed. The outline offers to place them.

import { type DocInfo, docFile } from '../shared/docs.ts';
import type { Board } from './board.ts';

export interface UnplacedDoc {
  slug: string;
  title: string;
  /** Its file, so two with the same title can be told apart. */
  file: string;
}

/** The documents with no card, by title. */
export function docsWithoutCards(bySlug: Record<string, DocInfo>, board: Board | null): UnplacedDoc[] {
  if (!board) return [];
  const carded = new Set((board.docs ?? []).map((d) => d.slug));
  return Object.values(bySlug)
    .filter((doc) => !carded.has(doc.slug))
    .map((doc) => ({ slug: doc.slug, title: doc.title.trim() || doc.slug, file: docFile(doc.slug) }))
    .sort((a, b) => a.title.localeCompare(b.title) || a.slug.localeCompare(b.slug));
}

/** Those whose title or file has the query in it, ignoring case and the space around it, as the outline filters. */
export function filterUnplaced(docs: UnplacedDoc[], query: string): UnplacedDoc[] {
  const q = query.trim().toLowerCase();
  if (!q) return docs;
  return docs.filter((d) => d.title.toLowerCase().includes(q) || d.file.toLowerCase().includes(q));
}
