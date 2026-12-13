// A card for a document that has none, asked of the open board: Claude's new documents get one this way, sent by the
// server as the `place-docs` event and parsed by the shell as untrusted data.

import { isDocSlug, MAX_DOCS } from './docs.ts';
import { isObject } from './guards.ts';

/** Pages a card is placed near: more than this and it's no longer "near" anything. */
const MAX_ABOUT = 20;
const MAX_ABOUT_LENGTH = 200;

/** A page's path or a screen's name, as a document's `about` gives them. */
const isAboutEntry = (v: unknown): v is string =>
  typeof v === 'string' && v.length > 0 && v.length <= MAX_ABOUT_LENGTH && [...v].every((c) => c.charCodeAt(0) >= 0x20);

export interface DocPlacement {
  slug: string;
  /** The pages (or screens' names) the document is about, so its card goes beside the screens showing them. */
  about: string[];
  /** Which request this is, given by the server: a board claims it before placing, so one of several tabs does. */
  id?: string;
}

const MAX_ID = 100;
const isRequestId = (v: unknown): v is string =>
  typeof v === 'string' && v.length > 0 && v.length <= MAX_ID && [...v].every((c) => c.charCodeAt(0) >= 0x20);

export const PLACE_DOCS_EVENT = 'place-docs';

function placementOf(value: unknown): DocPlacement | null {
  if (!isObject(value) || !isDocSlug(value.slug)) return null;
  const about = Array.isArray(value.about) ? value.about.filter(isAboutEntry).slice(0, MAX_ABOUT) : [];
  return isRequestId(value.id) ? { slug: value.slug, about, id: value.id } : { slug: value.slug, about };
}

/** The documents to place, from a `place-docs` event: `{ docs: DocPlacement[] }`. Anything malformed is left out. */
export function parsePlaceDocs(data: unknown): DocPlacement[] {
  const list = isObject(data) && Array.isArray(data.docs) ? data.docs.slice(0, MAX_DOCS) : [];
  const seen = new Set<string>();
  const out: DocPlacement[] = [];
  for (const item of list) {
    const p = placementOf(item);
    if (!p || seen.has(p.slug)) continue;
    seen.add(p.slug);
    out.push(p);
  }
  return out;
}
