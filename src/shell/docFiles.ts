// The canvas's server's documents (`src/shared/docs.ts`): listing them, making one and writing one. Nothing it answers
// is trusted: each answer goes through the same parsers as the event stream's.

import { type DocInfo, type DocStamp, parseDocInfo, parseDocList, parseOmitted } from '../shared/docs.ts';
import { acting } from './pageKey.ts';

const API = '/__canvas/api/docs';

type Fetch = typeof acting;

const json = (body: unknown): RequestInit => ({
  headers: { 'content-type': 'application/json' },
  body: JSON.stringify(body),
});

async function infoFrom(res: Response): Promise<DocInfo | null> {
  if (!res.ok) return null;
  return parseDocInfo(await res.json().catch(() => null));
}

/** Every document in the project and how many more it left out as too many, or null when the server couldn't say. */
export async function listedDocs(get: Fetch = acting): Promise<{ docs: DocInfo[]; omitted: number } | null> {
  const res = await get(API);
  if (!res.ok) return null;
  const data = (await res.json().catch(() => null)) as { docs?: unknown } | null;
  return data && Array.isArray(data.docs) ? { docs: parseDocList(data.docs), omitted: parseOmitted(data) } : null;
}

/** One document as the server has it now, or null when it's gone or the server couldn't say. */
export async function readDoc(slug: string, get: Fetch = acting): Promise<DocInfo | null> {
  return infoFrom(await get(`${API}/${slug}`));
}

/**
 * Name a document's file after its title (`DocFiles.rename`). Resolves to it under its new name, or null if refused.
 * With `typing`, the server writes it first, in the same step: one request holds the title and what came with it.
 */
export async function renameDocFile(
  slug: string,
  title: string,
  typing?: string,
  get: Fetch = acting,
): Promise<DocInfo | null> {
  const init = json(typing === undefined ? { title } : { title, text: typing });
  // Sent with `keepalive` so a page that's going away still finishes it, as a write does (`writeDoc`), if it fits.
  const keepalive = new TextEncoder().encode(init.body as string).length < KEEPALIVE_BODY;
  return infoFrom(await get(`${API}/${slug}/rename`, { method: 'POST', keepalive, ...init }));
}

/** A new document named from `title`, holding `text` whole: typing whose file went elsewhere, saved anew. */
export async function createDocWith(
  title: string,
  text: string,
  replaces?: string,
  get: Fetch = acting,
): Promise<DocInfo | null> {
  return infoFrom(await get(API, { method: 'POST', ...json({ title, text, replaces }) }));
}

/** A new document's file, named from `title` (or by the server, without one). */
export async function createDoc(title?: string, get: Fetch = acting): Promise<DocInfo | null> {
  return infoFrom(await get(API, { method: 'POST', ...json(title ? { title } : {}) }));
}

/** A copy of a document in a file of its own; `hidden` keeps it from Claude from the start, as its card will. */
export async function copyDoc(slug: string, hidden: boolean, get: Fetch = acting): Promise<DocInfo | null> {
  return infoFrom(await get(API, { method: 'POST', ...json({ copyOf: slug, ...(hidden && { hidden }) }) }));
}

/** What a write comes to: the document as the server now holds it, `gone` when it has no file of that name, or null. */
export type DocWrite = DocInfo | 'gone' | null;

/** The most a body sent with `keepalive` may be: browsers refuse one over 64 KB, and this leaves room for the rest. */
export const KEEPALIVE_BODY = 60_000;

const bodyOf = (text: string) => JSON.stringify({ text });

/** Whether a write of this text can be sent as the page goes. */
export const fitsKeepalive = (text: string): boolean => new TextEncoder().encode(bodyOf(text)).length < KEEPALIVE_BODY;

/**
 * Replace a document's whole file. `keepalive` lets the write finish while the page is going away, for a body small
 * enough to be let. The server makes no file here: a 404 means the document was renamed or removed, and is `gone`.
 */
export async function writeDoc(slug: string, text: string, keepalive = false, get: Fetch = acting): Promise<DocWrite> {
  const res = await get(`${API}/${slug}`, {
    method: 'PUT',
    keepalive: keepalive && fitsKeepalive(text),
    headers: { 'content-type': 'application/json' },
    body: bodyOf(text),
  });
  return res.status === 404 ? 'gone' : infoFrom(res);
}

/**
 * The rename the `docs` event shows, if it clearly shows one: exactly one document gone and exactly one new, changed
 * at the same moment (a rename keeps the file's time). The caller still checks the new one says the same.
 */
export function movedDoc(list: DocInfo[], stamps: DocStamp[]): { from: DocInfo; to: string } | null {
  const listed = new Set(stamps.map((s) => s.slug));
  const have = new Set(list.map((d) => d.slug));
  const gone = list.filter((d) => !listed.has(d.slug));
  const added = stamps.filter((s) => !have.has(s.slug));
  if (gone.length !== 1 || added.length !== 1 || gone[0].updatedAt !== added[0].updatedAt) return null;
  return { from: gone[0], to: added[0].slug };
}

/** The list with one document put in, replacing the one of its name. */
export function withDocInfo(list: DocInfo[], doc: DocInfo): DocInfo[] {
  const at = list.findIndex((d) => d.slug === doc.slug);
  if (at < 0) return [...list, doc];
  return list.map((d, i) => (i === at ? doc : d));
}

/** The documents the `docs` event lists that this list hasn't got, or has an older copy of: the ones to fetch. */
export const staleDocs = (list: DocInfo[], stamps: DocStamp[]): string[] => {
  const have = new Map(list.map((d) => [d.slug, d.updatedAt]));
  return stamps.filter((s) => have.get(s.slug) !== s.updatedAt).map((s) => s.slug);
};

/** The list without the documents the `docs` event no longer lists; the same list when that's none of them. */
export function withListedDocs(list: DocInfo[], stamps: DocStamp[]): DocInfo[] {
  const listed = new Set(stamps.map((s) => s.slug));
  const kept = list.filter((d) => listed.has(d.slug));
  return kept.length === list.length ? list : kept;
}
