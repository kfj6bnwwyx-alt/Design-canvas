// A draft screen is a page that isn't in the app yet: plain HTML in `.canvas/drafts/`, served on an origin of its own at
// a reserved path. To the board it's a screen like any other, so comments, edits and variants work on it unchanged.

/** The canvas's folder in a project. */
export const CANVAS_FOLDER = '.canvas';

export const DRAFT_BASE = '/__canvas-draft/';
export const DRAFT_FOLDER = `${CANVAS_FOLDER}/drafts`;
/** The most HTML one draft may hold: a page, not a place to keep images. */
export const MAX_DRAFT = 900_000;

const SLUG = /^[a-z0-9](?:[a-z0-9-]{0,58}[a-z0-9])?$/;

/** A name as a draft's file name, or null if nothing in it can be used. */
export function slugify(name: string): string | null {
  const slug = name
    .normalize('NFKD')
    .toLowerCase()
    .replace(/[^a-z0-9]+/g, '-')
    .slice(0, 60)
    .replace(/^-+|-+$/g, '');
  return SLUG.test(slug) ? slug : null;
}

export const draftPage = (slug: string) => `${DRAFT_BASE}${slug}`;

/** The draft a page shows, or null for a page of the app. Query and hash don't change which file it is. */
export function draftSlug(page: string): string | null {
  if (!page.startsWith(DRAFT_BASE)) return null;
  const slug = page.slice(DRAFT_BASE.length).split(/[?#]/)[0];
  return SLUG.test(slug) ? slug : null;
}

/** The file for an option on `page`: named after what it's an option for, so explorations don't overwrite each other. */
export function optionSlug(page: string, name: string): string | null {
  const of = draftSlug(page) ?? slugify(page) ?? 'home';
  return slugify(`${of.slice(0, 30)} ${name}`);
}

/** The draft a name in the drafts folder is the file of, or null for anything else there: the canvas shows no other. */
export function fileSlug(name: string): string | null {
  const slug = name.endsWith('.html') ? name.slice(0, -'.html'.length) : '';
  return SLUG.test(slug) ? slug : null;
}

export const draftFile = (slug: string) => `${DRAFT_FOLDER}/${slug}.html`;

/** The draft pages a `drafts-changed` event names, whatever else it carries: only a draft's page is a page to show again. */
export function changedDraftPages(data: unknown): string[] {
  const pages = (data as { pages?: unknown } | null)?.pages;
  if (!Array.isArray(pages)) return [];
  return pages.filter((p): p is string => typeof p === 'string' && draftSlug(p) !== null).slice(0, 200);
}
