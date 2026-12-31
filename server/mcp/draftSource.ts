import { sheetAt } from '../../src/shared/componentSheet.ts';
import { deviceByName } from '../../src/shared/devices.ts';
import { draftSlug, MAX_DRAFT } from '../../src/shared/drafts.ts';
import type { SnapshotInfo } from '../../src/shared/snapshots.ts';
import { MAX_ELEMENT_HTML, MAX_SWAP_CSS, swapElement } from '../draftFromPage.ts';
import { MAX_DRAFT_FILE } from '../drafts.ts';
import type { PageRead } from '../pageFetch.ts';

/** What the draft tool was given to make a page from: the whole page, or one element to put in a page's place. */
export interface DraftInput {
  html?: string;
  from_page?: string;
  selector?: string;
  element_html?: string;
  css?: string;
  device?: string;
}

/** Where the page an element is swapped into comes from. */
export interface PageSources {
  /** Whether this canvas keeps last-seen copies of pages at all (not for a deployed site, nor with no app). */
  keepsSnapshots: boolean;
  lastSeen: (page: string, width: number) => Promise<{ info: SnapshotInfo; html: string; faces?: string } | null>;
  /** The canvas has no app at all (--no-app). */
  noApp: boolean;
  /** The page as the app serves it now, for one there's no saved copy of (pageFetch.ts). */
  readPage: (page: string) => Promise<PageRead>;
  /** Has an open screen of the page say how it looks now, so that there is a saved copy; false where none could. */
  fresh?: (page: string, width: number) => Promise<boolean>;
  /** A draft's own file. */
  readDraft: (slug: string) => Promise<string | null>;
}

export type Source = { html: string; from?: string; note?: string } | { error: string };

const NO_APP =
  "This canvas has no app (--no-app), so there's no page to swap an element into: send the whole page as html.";
const NOT_READ = (page: string, why: string) =>
  `There's no saved copy of ${page}, and it couldn't be read from the app: ${why}. Open it on the board while the app runs, ` +
  'or send the whole page as html.';
/** What a sheet's page is as it's served: nothing, until its script has run. */
const NO_SHEET = (page: string) =>
  `There's no saved copy of ${page} yet, and no screen of it answered. It draws itself with a script, so what the app ` +
  'serves is empty. Say so to the person, who can open it on the board and ask again. Draw no option.';
const BOTH =
  'Give either html (a whole page) or from_page with selector and element_html (one element swapped into a page), not both.';
const NEITHER = 'Give html (a whole page), or from_page with selector and element_html.';
const PARTS = 'from_page needs selector and element_html too.';
const TOO_BIG = (what: string, max: number) => `${what} is over ${max} characters. Make it smaller.`;

/** What was asked for is one of the two ways to make a page, and in bounds; else why not. */
function checked(i: DraftInput): { error: string } | null {
  const swapping = i.from_page !== undefined || i.selector !== undefined || i.element_html !== undefined;
  if (i.html !== undefined && swapping) return { error: BOTH };
  if (i.html === undefined && !swapping) return { error: NEITHER };
  if (i.html !== undefined) return i.html.length > MAX_DRAFT ? { error: TOO_BIG('The html', MAX_DRAFT) } : null;
  if (!i.from_page || !i.selector || i.element_html === undefined) return { error: PARTS };
  if (i.element_html.length > MAX_ELEMENT_HTML) return { error: TOO_BIG('element_html', MAX_ELEMENT_HTML) };
  if ((i.css?.length ?? 0) > MAX_SWAP_CSS) return { error: TOO_BIG('css', MAX_SWAP_CSS) };
  return null;
}

interface Base {
  html: string;
  from: string;
  /** The rules of its fonts that nothing on it uses yet. */
  faces?: string;
  /** What couldn't be read of its look. */
  note?: string;
  /** How the page is named when the selector doesn't fit it. */
  where?: string;
}

/**
 * How often an open sheet is asked for its copy, and how long is left between: a page still arriving declines, for five
 * seconds at most, and a sheet has often only just been put on the board.
 */
const SHEET_ASKS = 6;
const SHEET_PAUSE = 1500;

/** What a screen last showed of a page, asking an open one to say it now where nothing was kept yet. */
async function savedCopy(page: string, width: number, { lastSeen, fresh }: PageSources) {
  const seen = await lastSeen(page, width);
  if (seen || !fresh) return seen;
  await fresh(page, width).catch(() => false);
  return lastSeen(page, width);
}

/** A sheet as it is now: one kept from earlier may be of other code than the option is to be compared with. */
async function sheetCopy(page: string, width: number, { lastSeen, fresh }: PageSources) {
  let isFresh = false;
  for (let i = 0; fresh && !isFresh && i < SHEET_ASKS; i++) {
    if (i) await new Promise((r) => setTimeout(r, SHEET_PAUSE));
    isFresh = await fresh(page, width).catch(() => false);
  }
  const seen = await lastSeen(page, width);
  return seen && { ...seen, old: !isFresh };
}

const OLD = ', a copy kept from earlier: no open screen of it answered';

/** The page as a screen has shown it, where there is a copy of that. */
async function seenPage(page: string, width: number, src: PageSources): Promise<Base | null> {
  if (!src.keepsSnapshots) return null;
  const seen = sheetAt(page) === null ? await savedCopy(page, width, src) : await sheetCopy(page, width, src);
  if (!seen) return null;
  const from = `${page} as last seen at ${seen.info.width}px wide${'old' in seen && seen.old ? OLD : ''}`;
  return { html: seen.html, from, faces: seen.faces };
}

/** The page to put one element into: a draft's file, what the screen last showed, or what the app serves. */
async function basePage(page: string, device: string | undefined, src: PageSources): Promise<Base | { error: string }> {
  const slug = draftSlug(page);
  if (slug) {
    const html = await src.readDraft(slug);
    return html === null ? { error: `There's no draft at ${page}.` } : { html, from: `the draft ${page}` };
  }
  if (src.noApp) return { error: NO_APP };
  const seen = await seenPage(page, deviceByName(device).width, src);
  if (seen) return seen;
  if (sheetAt(page) !== null) return { error: NO_SHEET(page) };
  const read = await src.readPage(page);
  if ('error' in read) return { error: NOT_READ(page, read.error) };
  return {
    html: read.html,
    note: read.note,
    from: `${page} as the app serves it, with no scripts run`,
    where: `the HTML the app serves for ${page} (what its scripts draw isn't in it)`,
  };
}

/** The HTML for a draft: the page as sent, or the saved page with the element swapped. */
export async function draftSource(i: DraftInput, src: PageSources): Promise<Source> {
  const refused = checked(i);
  if (refused) return refused;
  if (i.html !== undefined) return { html: i.html };
  const base = await basePage(i.from_page as string, i.device, src);
  if ('error' in base) return base;
  const swapped = swapElement(base.html, {
    selector: i.selector as string,
    elementHtml: i.element_html as string,
    ...(i.css && { css: i.css }),
    ...(base.faces && { faces: base.faces }),
    ...(base.where && { where: base.where }),
  });
  if ('error' in swapped) return swapped;
  if (Buffer.byteLength(swapped.html) > MAX_DRAFT_FILE) {
    return { error: 'The page with the swap is too large for a draft.' };
  }
  return { html: swapped.html, from: base.from, ...(base.note && { note: base.note }) };
}
