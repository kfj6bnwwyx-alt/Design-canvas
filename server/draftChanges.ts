import { createHash } from 'node:crypto';

/** What a draft's text comes to, to tell whether a file is the one the canvas last wrote or saw. */
export const textHash = (text: string): string => createHash('sha1').update(text).digest('hex');

/**
 * The drafts whose file now says something other than what the canvas last wrote or saw, by slug, and what it knows
 * after looking. A file the canvas wrote itself reads back as what it wrote, so it's no change; one that went away is
 * forgotten without being announced, since there's no page left to show.
 */
export function draftsChanged(
  known: ReadonlyMap<string, string>,
  now: ReadonlyMap<string, string>,
): { changed: string[]; known: Map<string, string> } {
  const changed = [...now].filter(([slug, hash]) => known.get(slug) !== hash).map(([slug]) => slug);
  return { changed, known: new Map(now) };
}
