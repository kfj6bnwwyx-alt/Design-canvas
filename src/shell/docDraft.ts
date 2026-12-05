// A document open for writing: the person's text, the file's text it was written over, and what to do when the file
// changes underneath (by Claude, by hand, in another tab). Saving is last-write-wins, but a newer file is never written
// over without the person choosing to: their typing stays, and they're offered the new one.

import { type DocParts, docText, parseDoc } from '../shared/docs.ts';

export interface DocDraft {
  /** The file as it was read, for the frontmatter the editor doesn't show. */
  parts: DocParts;
  title: string;
  body: string;
  /** The file's text the person's typing builds on: what's on disk as far as they know. */
  base: string;
  /** Texts sent to be saved and not yet heard back: the file coming back as one of them is our own write. */
  sent: string[];
  /** The file changed underneath while there was unsaved typing: its text, waiting for the person to choose. */
  elsewhere: string | null;
  /**
   * The editor's last change couldn't be written as Markdown (it always can, short of a fault): what's on screen is
   * more than `body`, so it counts as unsaved, and nothing replaces it without asking.
   */
  stuck: boolean;
}

export function startDraft(text: string): DocDraft {
  const parts = parseDoc(text);
  return { parts, title: parts.title, body: parts.body, base: text, sent: [], elsewhere: null, stuck: false };
}

/** The whole file the draft would write. Frontmatter the editor doesn't know is kept as it was. */
export const draftText = (d: DocDraft): string => docText({ ...d.parts, title: d.title, body: d.body });

/** Typing not yet in the file, or on screen and not written at all (`stuck`). */
export const isDirty = (d: DocDraft): boolean => d.stuck || draftText(d) !== d.base;

/** Whether to write it now: something new to say, and no choice waiting about a newer file. */
export const shouldSave = (d: DocDraft): boolean =>
  d.elsewhere === null && draftText(d) !== d.base && !d.sent.includes(draftText(d));

/** Whether the editor's last change could be written. */
export const stuck = (d: DocDraft, now: boolean): DocDraft => (d.stuck === now ? d : { ...d, stuck: now });

export const typed = (d: DocDraft, change: Partial<Pick<DocDraft, 'title' | 'body'>>): DocDraft => ({
  ...d,
  ...change,
});

export const markSent = (d: DocDraft, text: string): DocDraft => ({ ...d, sent: [...d.sent, text] });

/** The server took a write: the file is now that text. */
export const saved = (d: DocDraft, text: string): DocDraft => ({
  ...d,
  base: text,
  sent: d.sent.filter((s) => s !== text),
});

/** A write failed: it can be tried again. */
export const unsent = (d: DocDraft, text: string): DocDraft => ({ ...d, sent: d.sent.filter((s) => s !== text) });

/**
 * The file as the server now says it is. Our own write coming back moves the base; with nothing unsaved the new text
 * is simply shown; otherwise the person's typing stays and the new file waits in `elsewhere` for them to choose.
 */
export function received(d: DocDraft, text: string): DocDraft {
  if (text === d.base || text === d.elsewhere) return d;
  if (d.sent.includes(text) || text === draftText(d)) return saved(d, text);
  if (!isDirty(d)) return startDraft(text);
  return { ...d, elsewhere: text };
}

/** Take the file as it changed elsewhere, dropping the unsaved typing. */
export const loadTheirs = (d: DocDraft): DocDraft => (d.elsewhere === null ? d : startDraft(d.elsewhere));

/** Keep the typing: it's written over the newer file on the next save, keeping that file's other frontmatter. */
export const keepMine = (d: DocDraft): DocDraft =>
  d.elsewhere === null ? d : { ...d, parts: parseDoc(d.elsewhere), base: d.elsewhere, elsewhere: null };

/**
 * A draft from typing held in browser storage as the page last went (`heldDocs.ts`), against the file as it is now:
 * over the same file it's simply unsaved typing; over a file changed since, the new file waits for the person to choose.
 */
export function startFromHeld(held: { text: string; base: string }, file: string): DocDraft {
  const mine = parseDoc(held.text);
  return received({ ...startDraft(held.base), parts: mine, title: mine.title, body: mine.body }, file);
}

/** What a new document is called until it's given a title of its own. */
export const UNTITLED = 'Untitled';

/**
 * What the title field holds. A document still called Untitled shows an empty field with that as its hint, so a title
 * typed into it, wherever the cursor was put, replaces the stand-in and isn't added to it.
 */
export const titleFieldValue = (title: string): string => (title.trim() === UNTITLED ? '' : title);
