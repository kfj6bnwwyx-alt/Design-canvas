import fs from 'node:fs/promises';
import type http from 'node:http';
import path from 'node:path';
import { draftFile, draftPage, draftSlug, slugify } from '../src/shared/drafts.ts';
import { draftsChanged, textHash } from './draftChanges.ts';
import { disarmedDraft } from './draftHtml.ts';
import { moveDraftAside } from './draftRemoved.ts';
import { draftsInUse } from './draftTidy.ts';
import { watchFolder } from './folderWatch.ts';
import { escapeHtml } from './http.ts';
import { injectInspector } from './inject.ts';
import { listOwnFolder, OwnFileTooLarge, readOwnFile, writeOwnFile } from './ownFile.ts';

const NEW_DRAFT = 'New draft';

/**
 * A draft's file, in bytes. Claude's and the canvas's are smaller, and one written by hand may have an image or two in it.
 * Checking what a draft does stops everything else, for most of a second at this size.
 */
export const MAX_DRAFT_FILE = 8 * 1024 * 1024;

const page = (title: string, body: string) => `<!doctype html>
<html lang="en">
<head>
<meta charset="utf-8">
<meta name="viewport" content="width=device-width, initial-scale=1">
<title>${title}</title>
<style>
  body { margin: 0; padding: 64px 32px; font: 16px/1.5 system-ui, sans-serif; color: #333; }
  h1 { margin: 0 0 8px; font-size: 24px; }
  p { margin: 0; max-width: 40em; }
</style>
</head>
<body>
${body}
</body>
</html>
`;

/** What a draft says before Claude has written it. */
const blankDraft = (name: string) =>
  page(
    escapeHtml(name),
    `<h1>${escapeHtml(name)}</h1>\n<p>An empty draft. Tell Claude what this screen should be in the box under it, or double-click this text to write it here and press Build.</p>`,
  );

/** What a canvas with no app shows on any page that isn't a draft. */
const NO_APP_PAGE = page(
  'No app',
  '<h1>This canvas has no app</h1>\n<p>Add a draft from the toolbar, or ask Claude to draft a screen, and delete this one.</p>',
);

/** The draft screens of a project, as files in `.canvas/drafts/`, so they're shared through git like the board. */
export class DraftFiles {
  constructor(private readonly root: string) {}

  private file(slug: string) {
    return path.join(this.root, draftFile(slug));
  }

  /** Write a draft, replacing one of the same name. Returns the project-relative file. */
  async write(slug: string, html: string): Promise<string> {
    await writeOwnFile(this.root, this.file(slug), html);
    // Written here, so hearing the file change isn't news.
    this.known.set(slug, textHash(html));
    this.written.add(slug);
    return draftFile(slug);
  }

  /**
   * Before `slug` is written over: a file that no screen of `pages` shows, nor is reached from one that is, belonged to
   * a removed screen, and is moved to `.removed/` so it isn't lost. Returns where it went, or null when nothing moved.
   */
  async keepUnshown(slug: string, next: string, pages: string[]): Promise<string | null> {
    const old = await this.read(slug).catch((err: unknown) => {
      if (err instanceof OwnFileTooLarge) return '';
      throw err;
    });
    if (old === null || old === next || (await draftsInUse(this.root, pages)).has(slug)) return null;
    return this.setAside(slug);
  }

  /** Move a draft to `.removed/`, never deleting it, and return where it went. */
  async setAside(slug: string): Promise<string> {
    const kept = await moveDraftAside(this.root, this.file(slug), slug);
    this.known.delete(slug);
    return kept;
  }

  /**
   * The screens of `before` are now those of `after`: a draft that left the board gets its file's time set to now, so
   * the 14 days the tidy-up waits (`draftTidy.ts`) count from when it left, not from when it was last written.
   */
  async markLeft(before: string[], after: string[]): Promise<void> {
    const still = new Set(after.map(draftSlug));
    if (before.every((page) => still.has(draftSlug(page)))) return;
    const [was, is] = await Promise.all([draftsInUse(this.root, before), draftsInUse(this.root, after)]);
    const now = new Date();
    for (const slug of was) {
      if (is.has(slug)) continue;
      const file = this.file(slug);
      const own = await fs.lstat(file).catch(() => null);
      if (own?.isFile()) await fs.utimes(file, now, now).catch(() => {});
    }
  }

  /** What each draft's file said when this last wrote or looked at it. */
  private known = new Map<string, string>();
  /** The drafts written here since a look began, whose files that look may have read before the write. */
  private written = new Set<string>();

  /**
   * Hear drafts whose files are changed by anything but this (an editor, a script, git), once for a burst of writes,
   * with their slugs. What this writes itself, and the canvas already announces, isn't heard. Returns a function that
   * stops listening.
   */
  watch(onChanged: (slugs: string[]) => void, wait?: number): () => void {
    let stopped = false;
    let looking: Promise<void> = Promise.resolve();
    const look = async (announce: boolean) => {
      this.written.clear();
      const now = new Map<string, string>();
      for (const slug of await this.list()) {
        const text = await this.read(slug).catch(() => null);
        if (text !== null) now.set(slug, textHash(text));
      }
      // What was written meanwhile is what the canvas says it is, whatever this read.
      for (const slug of this.written) {
        const mine = this.known.get(slug);
        if (mine === undefined) now.delete(slug);
        else now.set(slug, mine);
      }
      const { changed, known } = draftsChanged(this.known, now);
      this.known = known;
      if (announce && changed.length && !stopped) onChanged(changed);
    };
    // What's there when listening starts is the baseline, announced to nobody.
    looking = look(false).catch(() => {});
    const stop = watchFolder(
      path.dirname(this.file('x')),
      () => {
        looking = looking.then(() => look(true)).catch(() => {});
      },
      wait,
    );
    return () => {
      stopped = true;
      stop();
    };
  }

  read(slug: string): Promise<string | null> {
    return readOwnFile(this.root, this.file(slug), MAX_DRAFT_FILE);
  }

  /** The drafts there are, by slug. */
  async list(): Promise<string[]> {
    const files = await listOwnFolder(this.root, path.dirname(this.file('x')));
    return files.filter((f) => f.endsWith('.html')).map((f) => f.slice(0, -'.html'.length));
  }

  /** The last name-picking and writing, which the next waits for: two at once would pick the same name. */
  private creating: Promise<unknown> = Promise.resolve();

  /** A new empty draft, with a name not used yet. Several at once each get a name of their own. */
  createBlank(name = NEW_DRAFT): Promise<{ slug: string; name: string }> {
    const made = this.creating.then(() => this.pickAndWrite(name));
    this.creating = made.catch(() => {});
    return made;
  }

  private async pickAndWrite(name: string): Promise<{ slug: string; name: string }> {
    const taken = new Set(await this.list());
    const base = slugify(name) ?? slugify(NEW_DRAFT);
    for (let n = 1; ; n++) {
      const slug = n === 1 ? `${base}` : `${base}-${n}`;
      const title = n === 1 ? name : `${name} ${n}`;
      if (taken.has(slug)) continue;
      await this.write(slug, blankDraft(title));
      return { slug, name: title };
    }
  }
}

export interface PromoteDeps {
  drafts: DraftFiles;
  /** Whether the app serves this page. */
  pageServed: (page: string) => Promise<boolean>;
  /** Have an open board show `to` where it showed `from`; why it didn't, having heard from it, or null once it says it has. */
  swapPage: (from: string, to: string) => Promise<string | null>;
  /** Move what's pinned to the draft's page over to the built one. */
  moveThreads: (from: string, to: string) => Promise<void>;
}

/** Where the promoted draft's file is kept, or why it wasn't promoted. */
export type Promoted = { kept: string } | { why: string };

/**
 * Put a built page where a draft was, and move the draft aside. The board goes first: until one has answered that it
 * swapped the page nothing else changes. What comes after can fail, and then the draft is still where it was, which the
 * answer says, and asking again does what is left: a board that shows the page already has nothing more to swap.
 */
export async function promoteDraft(deps: PromoteDeps, slug: string, page: string): Promise<Promoted> {
  if ((await deps.drafts.read(slug)) === null) return { why: `There's no draft called ${slug}.` };
  if (!(await deps.pageServed(page)))
    return { why: `The app doesn't serve ${page} yet. Build it, and start the app if it's down.` };
  const from = draftPage(slug);
  const why = await deps.swapPage(from, page);
  if (why) return { why };
  try {
    await deps.moveThreads(from, page);
    return { kept: await deps.drafts.setAside(slug) };
  } catch (err) {
    return {
      why: `The draft's screens now show ${page}, but the rest wasn't done: ${(err as Error).message} The draft is still in .canvas/drafts, and nothing is lost. Once that is mended, call promote_draft again to finish.`,
    };
  }
}

/** Whether the app answers for this page, rather than with an error or not at all. It never asks anyone else. */
export async function pageServed(target: URL, page: string): Promise<boolean> {
  try {
    const url = new URL(page, target);
    if (url.origin !== target.origin) return false;
    // A redirect is an answer, and following one could leave the app.
    const res = await fetch(url, { redirect: 'manual', signal: AbortSignal.timeout(5000) });
    await res.body?.cancel();
    return res.status < 400;
  } catch {
    return false;
  }
}

/**
 * Claude writes these pages without asking, from whatever it was given to read, so nothing in one may send anything
 * anywhere. No script of a draft's runs: a script can send its own frame to another site with data in the address,
 * and no policy stops that. Only the inspector runs, from this origin, and `nosniff` stops one draft being loaded as a
 * script by another. `sandbox` stops a new window or moving the page around the frame. Some things get past all of that
 * (`<meta>` refresh, `<link rel="prerender">`), and `disarmedDraft` takes those out. What's left is a link someone clicks.
 * Drafts may use what the app serves for its look, and Google Fonts, which only sees which fonts are asked for.
 */
export const draftCsp = (appOrigin: string) =>
  [
    "default-src 'self' data: blob:",
    "script-src 'self'",
    `style-src 'self' 'unsafe-inline' ${appOrigin} https://fonts.googleapis.com`,
    `font-src 'self' data: ${appOrigin} https://fonts.gstatic.com`,
    `img-src 'self' data: blob: ${appOrigin}`,
    "frame-src 'none'",
    "object-src 'none'",
    "form-action 'none'",
    "base-uri 'none'",
    'sandbox allow-scripts allow-same-origin',
  ].join('; ');

function html(res: http.ServerResponse, status: number, body: string, appOrigin: string, shellPort?: number) {
  const served = injectInspector(disarmedDraft(body), shellPort);
  res
    .writeHead(status, {
      'content-type': 'text/html; charset=utf-8',
      'cache-control': 'no-store',
      'content-security-policy': draftCsp(appOrigin),
      'x-content-type-options': 'nosniff',
      'x-dns-prefetch-control': 'off',
    })
    .end(served);
}

/** What to show for a draft page, and with what status. */
async function draftToShow(drafts: DraftFiles, url: string): Promise<{ status: number; body: string }> {
  const slug = draftSlug(url);
  try {
    const body = slug && (await drafts.read(slug));
    if (body) return { status: 200, body };
  } catch (err) {
    if (!(err instanceof OwnFileTooLarge)) throw err;
    const why =
      "<h1>This draft is too large</h1>\n<p>Its file in .canvas/drafts is too large to show, so it wasn't read.</p>";
    return { status: 413, body: page('Draft too large', why) };
  }
  const gone = '<h1>No such draft</h1>\n<p>Its file is gone from .canvas/drafts.</p>';
  return { status: 404, body: page('No such draft', gone) };
}

/** Answer a request on the drafts' origin for a draft page, with the inspector in it. */
export async function serveDraft(
  drafts: DraftFiles,
  url: string,
  res: http.ServerResponse,
  appOrigin: string,
  shellPort?: number,
): Promise<void> {
  const { status, body } = await draftToShow(drafts, url);
  html(res, status, body, appOrigin, shellPort);
}

/** The page a canvas with no app answers with, for anything that isn't a draft. */
export const serveNoApp = (res: http.ServerResponse, appOrigin: string, shellPort?: number) =>
  html(res, 404, NO_APP_PAGE, appOrigin, shellPort);
