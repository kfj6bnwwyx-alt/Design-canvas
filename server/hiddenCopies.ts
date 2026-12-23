// Copies of documents hidden from Claude (Duplicate on a document's card). The copy's file is there before the tab has
// saved a board with its card, and stays when its card is undone, so until a card on the saved board says whether it's
// hidden, it is. In memory: a document with no card isn't hidden after a restart, as before.

import { docCardSlugs, docsHiddenFromAI } from './documents.ts';

export class HiddenCopies {
  private readonly slugs = new Set<string>();

  add(slug: string): void {
    this.slugs.add(slug);
  }

  /** The copy's file has a new name. */
  renamed(from: string, to: string): void {
    if (this.slugs.delete(from)) this.slugs.add(to);
  }

  /** The documents hidden from Claude: those the saved board's cards hide, and copies it has no card for. */
  hiddenWith(board: unknown): Set<string> {
    const hidden = docsHiddenFromAI(board);
    if (!this.slugs.size) return hidden;
    const carded = docCardSlugs(board);
    for (const slug of this.slugs) if (!carded.has(slug)) hidden.add(slug);
    return hidden;
  }
}
