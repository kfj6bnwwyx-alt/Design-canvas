// A document (SPEC.md phase 9): a page of Markdown about the work, kept in `.canvas/docs/` and shown on the board beside
// the screens it describes. A note is a sentence; a document is a page. This is the file's format and what the canvas's
// server says about one, shared by the server, the board and the published viewer.

import { CANVAS_FOLDER, slugify } from './drafts.ts';
import { isObject } from './guards.ts';
import { joinedEnds, type LineEnd, mostlyEnds, withoutCr } from './lineEnds.ts';
import { isPath } from './paths.ts';

export const DOC_FOLDER = `${CANVAS_FOLDER}/docs`;
/** The most text one document may hold. */
export const MAX_DOC = 200_000;
export const MAX_DOC_TITLE = 120;
/** The most documents a project's folder is read for. */
export const MAX_DOCS = 200;
const MAX_ABOUT = 50;

const SLUG = /^[a-z0-9](?:[a-z0-9-]{0,58}[a-z0-9])?$/;

/** Whether this names a document's file: the same rule as a draft's. */
export const isDocSlug = (v: unknown): v is string => typeof v === 'string' && SLUG.test(v);

/** A title as a document's file name, or null if nothing in it can be used. */
export const docSlug = (title: string): string | null => slugify(title);

export const docFile = (slug: string) => `${DOC_FOLDER}/${slug}.md`;

/** A slug with `-n` on the end that still fits the 60 characters a slug may have; the first is the slug itself. */
export function numberedSlug(base: string, n: number): string {
  if (n === 1) return base;
  const suffix = `-${n}`;
  return `${base.slice(0, 60 - suffix.length).replace(/-+$/, '')}${suffix}`;
}

/** Whether `slug` is the name the canvas would give a document titled `title`, numbered or not. */
export function slugFitsTitle(slug: string, title: string): boolean {
  const base = docSlug(title);
  if (!base) return false;
  if (slug === base) return true;
  const n = /-(\d{1,4})$/.exec(slug)?.[1];
  return n !== undefined && Number(n) > 1 && slug === numberedSlug(base, Number(n));
}

/** Whether `slug` is a name the canvas made: from the title `title`, or a new document's before it had one. */
export const isAutoSlug = (slug: string, title: string): boolean =>
  /^untitled(?:-\d+)?$/.test(slug) || slugFitsTitle(slug, title);

/**
 * Whether a document whose file is `slug`, named from the title `from`, should be renamed for its new title `to`. Only
 * a name the canvas made is changed: a file someone named by hand keeps its name, and one already right stays.
 */
export const shouldRenameDoc = (slug: string, from: string, to: string): boolean =>
  docSlug(to) !== null && isAutoSlug(slug, from) && !slugFitsTitle(slug, to);

/** A document's file, read: what its frontmatter says, and the Markdown under it. */
export interface DocParts {
  /** From `title:`; empty when the file gives none. */
  title: string;
  /** From `about:`, the pages it describes, comma-separated in the file. */
  about: string[];
  /** Frontmatter lines the canvas doesn't read, kept as they were so writing the file back loses nothing. */
  other: string[];
  /** The text under the frontmatter, its line ends as the file has them. */
  body: string;
  /** How most of the file's lines end when that's CR LF (Windows) or CR (an old Mac); left out for the usual LF. */
  eol?: Exclude<LineEnd, '\n'>;
}

const FENCE = /^---[ \t]*$/;
const KEY = /^([A-Za-z][\w-]*):[ \t]*(.*)$/;

const unquote = (v: string) =>
  v
    .trim()
    .replace(/^(["'])(.*)\1$/, '$2')
    .trim();

function readHead(lines: string[]): Pick<DocParts, 'title' | 'about' | 'other'> {
  const head: Pick<DocParts, 'title' | 'about' | 'other'> = { title: '', about: [], other: [] };
  for (const line of lines) {
    const [, key, value] = KEY.exec(line) ?? [];
    if (key === 'title') head.title = unquote(value).slice(0, MAX_DOC_TITLE);
    else if (key === 'about') head.about = aboutFrom(value);
    else head.other.push(line);
  }
  return head;
}

const aboutFrom = (value: string): string[] =>
  value
    .split(',')
    .map(unquote)
    .filter((page) => isPath(page))
    .slice(0, MAX_ABOUT);

/** The lines of a text, whatever ends them, and where each starts in the text. */
function linesOf(text: string): { lines: string[]; starts: number[] } {
  const lines: string[] = [];
  const starts = [0];
  let at = 0;
  for (const m of text.matchAll(/\r\n|\r|\n/g)) {
    lines.push(text.slice(at, m.index));
    at = m.index + m[0].length;
    starts.push(at);
  }
  lines.push(text.slice(at));
  return { lines, starts };
}

/**
 * A document's text taken apart. A file with no frontmatter is all body. The body keeps the file's line ends, which are
 * written back as they were (`docText`); only its frontmatter is found by lines.
 */
export function parseDoc(text: string): DocParts {
  const { lines, starts } = linesOf(text);
  const ending = mostlyEnds(text);
  const eol = ending === '\n' ? {} : { eol: ending };
  const end = FENCE.test(lines[0] ?? '') ? lines.findIndex((line, i) => i > 0 && FENCE.test(line)) : -1;
  if (end < 0) return { title: '', about: [], other: [], body: text, ...eol };
  const body = end + 1 < lines.length ? text.slice(starts[end + 1]) : '';
  return { ...readHead(lines.slice(1, end)), body: body.replace(/^(\r\n|\r|\n)/, ''), ...eol };
}

/** A document's body as text to show, with every line ending as LF. */
export const bodyOf = (text: string): string => withoutCr(parseDoc(text).body);

/** A title is written on one line, quoted when a colon or a quote in it would read as something else. */
const titleLine = (title: string) => {
  const flat = title.replace(/\s+/g, ' ').trim().slice(0, MAX_DOC_TITLE);
  return /[:#"']/.test(flat) ? `title: "${flat.replace(/"/g, "'")}"` : `title: ${flat}`;
};

/** A document's file from its parts: `parseDoc` of this gives them back. */
export function docText(parts: DocParts): string {
  const head = [
    ...(parts.title.trim() ? [titleLine(parts.title)] : []),
    ...(parts.about.length ? [`about: ${parts.about.join(', ')}`] : []),
    ...parts.other,
  ];
  const e = parts.eol ?? '\n';
  return head.length ? joinedEnds([`---${e}${head.join(e)}${e}---${e}${e}`, parts.body]) : parts.body;
}

/** A document as a published board carries it: the frontmatter keys the viewer reads (`title`, `about`) and no other. */
export function withoutOtherFrontmatter(text: string): string {
  const parts = parseDoc(text);
  return parts.other.length ? docText({ ...parts, other: [] }) : text;
}

/** The text without what `isPart` says of its last characters. Not a pattern's work: one is slow on a long run of them. */
function withoutEnd(text: string, isPart: (c: string) => boolean): string {
  let end = text.length;
  while (end > 0 && isPart(text[end - 1])) end--;
  return text.slice(0, end);
}

const isBlank = (c: string): boolean => c === ' ' || c === '\t';

/** What a heading says, without the marks that may close it (`## Text ##`). One of marks alone is its first. */
function headingText(written: string): string {
  const said = withoutEnd(written, isBlank);
  return (
    withoutEnd(
      withoutEnd(said, (c) => c === '#'),
      isBlank,
    ) || said[0]
  );
}

/** What to call a document: its title, else its first heading, else its file's name. */
export function docTitle(slug: string, text: string): string {
  const { title } = parseDoc(text);
  if (title) return title;
  const body = bodyOf(text);
  const heading = /^#{1,6}[ \t]+(?=[^ \t\r\n])(.+)$/m.exec(body)?.[1];
  return (heading ? headingText(heading) : slug).slice(0, MAX_DOC_TITLE);
}

/**
 * A document as the canvas's server gives it (`GET /__canvas/api/docs`, `GET` and `PUT /__canvas/api/docs/<slug>`,
 * `POST /__canvas/api/docs` for a new one). `PUT` takes `{ text }` and only replaces a document that's there: one
 * renamed or removed answers 404, and nothing is made. `POST` takes `{ title?, text? }` and makes one, named from the
 * title and holding the text whole when there is one. Both answer with one of these. `POST
 * /__canvas/api/docs/<slug>/rename` takes `{ title }` and answers with the document under its new name, having moved
 * the saved board's cards for it first. The list holds at most `MAX_DOCS`, those with cards first.
 * When any document changes, by the board, by Claude or on disk, the event stream sends `docs` as `{ docs: DocStamp[] }`:
 * which documents there are and when each last changed, not their text, so a tab fetches only the ones it hasn't got.
 */
export interface DocInfo {
  slug: string;
  title: string;
  about: string[];
  /** The whole file, frontmatter included. */
  text: string;
  /** ISO time the file last changed. */
  updatedAt: string;
}

/** What the server builds a `DocInfo` from. */
export function docInfo(slug: string, text: string, updatedAt: string): DocInfo {
  return { slug, title: docTitle(slug, text), about: parseDoc(text).about, text, updatedAt };
}

/** A `DocInfo` from untrusted JSON, or null. */
export function parseDocInfo(v: unknown): DocInfo | null {
  if (!isObject(v) || !isDocSlug(v.slug) || typeof v.text !== 'string' || v.text.length > MAX_DOC) return null;
  const updatedAt = typeof v.updatedAt === 'string' ? v.updatedAt.slice(0, 64) : '';
  return docInfo(v.slug, v.text, updatedAt);
}

/** A list of them from untrusted JSON: what isn't one is dropped, and each slug is taken once. */
export function parseDocList(v: unknown): DocInfo[] {
  const seen = new Set<string>();
  const out: DocInfo[] = [];
  for (const item of Array.isArray(v) ? v.slice(0, MAX_DOCS) : []) {
    const doc = parseDocInfo(item);
    if (!doc || seen.has(doc.slug)) continue;
    seen.add(doc.slug);
    out.push(doc);
  }
  return out;
}

/** A document in the `docs` event: enough to tell whether the copy a tab holds is current. */
export interface DocStamp {
  slug: string;
  updatedAt: string;
}

/** The `docs` event's list from untrusted JSON: what isn't a stamp is dropped, and each slug is taken once. */
export function parseDocStamps(v: unknown): DocStamp[] {
  const list = isObject(v) && Array.isArray(v.docs) ? v.docs.slice(0, MAX_DOCS) : [];
  const seen = new Set<string>();
  const out: DocStamp[] = [];
  for (const item of list) {
    if (!isObject(item) || !isDocSlug(item.slug) || typeof item.updatedAt !== 'string' || seen.has(item.slug)) continue;
    seen.add(item.slug);
    out.push({ slug: item.slug, updatedAt: item.updatedAt.slice(0, 64) });
  }
  return out;
}

/** How many documents a list or the `docs` event says were left out for being past `MAX_DOCS`: a count, or none. */
export function parseOmitted(v: unknown): number {
  const n = isObject(v) ? v.omitted : 0;
  return typeof n === 'number' && Number.isSafeInteger(n) && n > 0 ? n : 0;
}

/** Whether `next` says anything `last` didn't: a document added, gone or changed. */
export function docStampsChanged(last: DocStamp[] | null, next: DocStamp[]): boolean {
  if (!last || last.length !== next.length) return true;
  return next.some((s, i) => s.slug !== last[i].slug || s.updatedAt !== last[i].updatedAt);
}
