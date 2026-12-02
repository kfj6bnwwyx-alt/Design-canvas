// Typing in a document that couldn't be sent as the page went (SPEC.md phase 9): a body too large for a write the
// browser keeps alive is held in browser storage instead, the way a board's unsent change is (`boardStore.ts`), and
// saved or offered on the next load.

import { type DocInfo, isDocSlug, MAX_DOC } from '../shared/docs.ts';
import { isObject } from '../shared/guards.ts';

const PREFIX = 'canvas:doc-draft:';

/**
 * The project typing is held for, from the server's config (`projectKey` in server/canvas.ts). Every project's canvas
 * runs on the same port by default, so they share this storage: one project's typing must never be saved into, or
 * offered in, another's document of the same name. Until it's known nothing is held or read.
 */
let project: string | null = null;

export function setHeldDocsProject(key: string | null): void {
  project = key;
}

const keyOf = (slug: string) => (project ? `${PREFIX}${project}:${slug}` : null);

/** Typing not sent, and the file's text it was typed over. */
export interface HeldDoc {
  text: string;
  base: string;
}

const isText = (v: unknown): v is string => typeof v === 'string' && v.length <= MAX_DOC;

export function holdDoc(slug: string, held: HeldDoc): void {
  const key = keyOf(slug);
  if (!key) return;
  try {
    localStorage.setItem(key, JSON.stringify({ project, ...held }));
  } catch {
    // private mode or full: the write sent as the page went is all there is
  }
}

/** What's held for this document in this project, or null. Storage is read as untrusted. */
export function heldDoc(slug: string): HeldDoc | null {
  const key = keyOf(slug);
  if (!key) return null;
  try {
    const data: unknown = JSON.parse(localStorage.getItem(key) ?? 'null');
    if (isObject(data) && data.project === project && isText(data.text) && isText(data.base))
      return { text: data.text, base: data.base };
  } catch {
    // unavailable or corrupt storage: nothing held
  }
  return null;
}

export function releaseDoc(slug: string): void {
  const key = keyOf(slug);
  if (!key) return;
  try {
    localStorage.removeItem(key);
  } catch {
    // unavailable storage held nothing
  }
}

/** The documents typing is held for in this project. */
export function heldDocSlugs(): string[] {
  const prefix = keyOf('');
  if (!prefix) return [];
  try {
    return Object.keys(localStorage)
      .filter((key) => key.startsWith(prefix))
      .map((key) => key.slice(prefix.length))
      .filter(isDocSlug);
  } catch {
    return [];
  }
}

type Save = (slug: string, text: string) => Promise<unknown>;

/** One held document against the file as it is now. */
async function restoreOne(slug: string, file: DocInfo | undefined, save: Save): Promise<void> {
  const held = heldDoc(slug);
  if (!held || !file) return;
  if (file.text === held.text) return releaseDoc(slug);
  // Nobody has changed the file since the typing was on top of it: it's simply saved, as it would have been.
  if (file.text !== held.base) return;
  const saved = await save(slug, held.text).catch(() => null);
  if (isObject(saved)) releaseDoc(slug);
}

/**
 * As the documents are first listed: typing held over a file still as it was is saved, and typing that did land is let
 * go. Typing over a file changed since stays held, offered as a choice when the document is next opened
 * (`useDocEditor`); typing for a file that's gone stays held too.
 */
export async function restoreHeldDocs(list: DocInfo[], save: Save): Promise<void> {
  const files = new Map(list.map((d) => [d.slug, d]));
  await Promise.all(heldDocSlugs().map((slug) => restoreOne(slug, files.get(slug), save)));
}
