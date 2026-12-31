// Last-seen snapshots of a board's screens (SPEC.md, "Last-seen snapshots"), as files in `.canvas/snapshots/`: the
// page as `<key>.html` and what's known of it as `<key>.json`, one per page and width (`snapshotKey`). They're one
// person's (large, changing all the time, and holding whatever a logged-in page showed), so they stay out of git (`keepLocalFilesOutOfGit`). What comes in is
// a page's own markup, so it's only bounded here; it's made harmless where it's served (`serveSnapshot`).

import { createHash } from 'node:crypto';
import fs from 'node:fs/promises';
import type http from 'node:http';
import path from 'node:path';
import { deviceByName } from '../src/shared/devices.ts';
import { isId } from '../src/shared/ids.ts';
import { pageKey } from '../src/shared/paths.ts';
import { coversPrivate, NO_PRIVATE_SETTING, type PrivateSetting } from '../src/shared/privateSelectors.ts';
import {
  isFaceRules,
  MAX_SNAPSHOT,
  MAX_SNAPSHOT_FACES,
  MAX_SNAPSHOTS_COUNT,
  MAX_SNAPSHOTS_TOTAL,
  parseSnapshotInfo,
  SNAPSHOT_FOLDER,
  type SnapshotInfo,
  type SnapshotUpload,
  snapshotId,
  snapshotMatch,
} from '../src/shared/snapshots.ts';
import { disarmedDraft, notGoneThrough } from './draftHtml.ts';
import {
  keepLocalFilesOutOfGit,
  listOwnFolder,
  OwnFileTooLarge,
  readOwnFile,
  removeOwnFile,
  writeOwnFile,
} from './ownFile.ts';
import { mayKeep } from './pageStatuses.ts';
import { pageShare } from './parsePage.ts';
import { leavesOutPrivate } from './privateHtml.ts';
import { type Copy, keptCopy } from './sharpSnapshot.ts';
import { inspectableSnapshot, MAX_SNAPSHOT_TAGS, type SnapshotInspector } from './snapshotPage.ts';

/** A snapshot's file, in bytes: what came in was counted the same way (`snapshotBytes`). */
const MAX_SNAPSHOT_FILE = MAX_SNAPSHOT;
/** What a snapshot's notes can take: a path, two numbers, the selectors it left out and rules of fonts. */
const MAX_INFO_FILE = 48 * 1024 + 2 * MAX_SNAPSHOT_FACES;
/** How many files are read at once when the folder is first looked at. */
const READ_AT_ONCE = 16;
/**
 * The rules a snapshot was written by (src/shared/privacy.ts), in its notes. One kept by older ones may hold what these
 * leave out, so it goes, and the page is written again the next time a screen shows it. One more for each change that
 * leaves out more.
 */
const RULES = 2;

interface SnapshotOptions {
  /** Whether this canvas keeps them: not for a deployed site (under `--review` or not), nor with no app. */
  on: boolean;
  now?: () => number;
  maxTotal?: number;
  maxCount?: number;
  /** Whether the app answers now: a page still open after it stopped shows its broken state, which mustn't be kept. */
  appUp?: () => Promise<boolean>;
  /** The status the proxy last served this page (its path and query) with, or null (pageStatuses.ts). */
  pageStatus?: (page: string) => number | null;
  /** What the project leaves out of its snapshots (privateSetting.ts). */
  privateSetting?: () => Promise<PrivateSetting>;
}

/** What's known of one snapshot on disk: its notes, if they read right, and its page's size. */
interface Entry {
  info: SnapshotInfo | null;
  /** The rules of its page's unused fonts, which only what is made of it is given. */
  faces?: string;
  size: number;
}

/** The worse of two statuses, the higher; null when neither says. */
const worseStatus = (a: number | null, b: number | null): number | null =>
  a === null ? b : b === null ? a : Math.max(a, b);

/** Run `use` on each, a few at a time. */
async function inBatches<T, R>(items: T[], use: (item: T) => Promise<R>): Promise<R[]> {
  const out: R[] = [];
  for (let i = 0; i < items.length; i += READ_AT_ONCE)
    out.push(...(await Promise.all(items.slice(i, i + READ_AT_ONCE).map(use))));
  return out;
}

/** A page that still has what is private in it: refused, and the person is told. */
export class StillPrivate extends Error {}

export class SnapshotFiles {
  readonly on: boolean;
  private writing: Promise<unknown> = Promise.resolve();
  /**
   * What's in the folder, kept up to date here so a write doesn't read every file again, and read again when the folder
   * has changed since (`at`, its modified time): another canvas on the project, or someone deleting by hand.
   */
  private cache: { at: number | null; index: Promise<Map<string, Entry>> } | null = null;
  private readonly now: () => number;
  private readonly maxTotal: number;
  private readonly maxCount: number;
  private readonly appUp: () => Promise<boolean>;
  private readonly pageStatus: (page: string) => number | null;
  /** What the project leaves out, as it is now. */
  readonly privateSetting: () => Promise<PrivateSetting>;

  constructor(
    private readonly root: string,
    o: SnapshotOptions,
  ) {
    this.on = o.on;
    this.now = o.now ?? Date.now;
    this.maxTotal = o.maxTotal ?? MAX_SNAPSHOTS_TOTAL;
    this.maxCount = o.maxCount ?? MAX_SNAPSHOTS_COUNT;
    this.appUp = o.appUp ?? (async () => true);
    this.pageStatus = o.pageStatus ?? (() => null);
    this.privateSetting = o.privateSetting ?? (async () => NO_PRIVATE_SETTING);
  }

  private folder(): string {
    return path.join(this.root, SNAPSHOT_FOLDER);
  }

  private file(id: string, ext: 'html' | 'json'): string {
    if (!isId(id)) throw new Error('not a snapshot');
    return path.join(this.folder(), `${id}.${ext}`);
  }

  /**
   * The error status `page` was served with, when it may still be kept (`mayKeep`); throws when it may not: a server
   * error, or a 4xx over a snapshot of the page working. The worse of what the proxy last served it with and what the
   * screen says its own load got (`said`): another screen's later load of the page mustn't vouch for this one's, and
   * a page saying it got a 200 can't make the proxy's record better.
   */
  private servedError(page: string, said: number | undefined, last: Entry | undefined): { status?: number } {
    const status = worseStatus(this.pageStatus(page), said ?? null);
    const replacesGood = !!last?.info && last.info.status === undefined;
    if (!mayKeep(status, replacesGood))
      throw new Error(
        status !== null && status >= 500
          ? 'The app served this page with an error, so what it shows isn’t kept.'
          : 'The app served this page with an error, so it isn’t kept over a good snapshot of it.',
      );
    return status !== null && status >= 400 ? { status } : {};
  }

  /** Keep a page's snapshot, replacing the last; the oldest others go if there would be too many or they'd take too much room. */
  write(upload: SnapshotUpload): Promise<SnapshotInfo> {
    const done = this.writing.then(() => this.writeNow(upload));
    this.writing = done.catch(() => {});
    return done;
  }

  private async writeNow(upload: SnapshotUpload): Promise<SnapshotInfo> {
    if (!this.on) throw new Error('This canvas keeps no snapshots.');
    if (!(await this.appUp())) throw new Error("The app isn't running, so what a page shows now isn't kept.");
    await this.leavesOutEnough(upload);
    const { width, scrollY, leftOut, elements, faces } = upload;
    const page = pageKey(upload.page);
    const id = snapshotKey(page, width);
    const index = await this.entries();
    const info: SnapshotInfo = {
      id,
      page,
      width,
      takenAt: this.now(),
      scrollY,
      ...this.servedError(page, upload.status, index.get(id)),
      ...(leftOut && { leftOut }),
      ...(elements !== undefined && { elements }),
    };
    const copy = keptCopy(upload.html, upload.sharp === true, await this.copyFor(upload, index.get(id)));
    if (copy.plain) info.plain = copy.plain;
    // A kept copy with a plain one behind it is the sharp one, whatever was just sent.
    if (upload.sharp || copy.plain) info.sharp = true;
    await keepLocalFilesOutOfGit(this.root);
    await writeOwnFile(this.root, this.file(id, 'html'), copy.html);
    await writeOwnFile(this.root, this.file(id, 'json'), `${JSON.stringify({ ...info, faces, rules: RULES })}\n`);
    const size = Buffer.byteLength(copy.html);
    index.set(id, { info, size, ...(faces && { faces }) });
    await this.ownChange();
    await this.trim(index, id);
    return { ...info, size };
  }

  /** The kept copy, where an upload could be measured against it: a sharp one, or a plain one over a sharp. */
  private async copyFor(upload: SnapshotUpload, last: Entry | undefined): Promise<Copy | null> {
    const info = last?.info;
    if (!info || !(upload.sharp || info.plain)) return null;
    const html = await this.read(info.id).catch(() => null);
    return html === null ? null : { html, plain: info.plain };
  }

  /** Throws for a page written out without leaving out what the project names now, or while what it names can't be read. */
  private async leavesOutEnough(upload: SnapshotUpload): Promise<void> {
    const { selectors, problem } = await this.privateSetting();
    if (problem) throw new Error(problem);
    if (!coversPrivate(upload.leftOut, selectors))
      throw new Error('This page was written out before the project named what to leave out, so it isn’t kept.');
    if (!leavesOutPrivate(upload.html, selectors))
      throw new StillPrivate('This page still has what it marks private in it, so it isn’t kept.');
  }

  /**
   * Remove the snapshots that may hold what the project now leaves out: those taken before it was named. While what it
   * names can't be read none goes, as none can be told from another.
   */
  private async dropUncovered(): Promise<void> {
    const { selectors } = await this.privateSetting();
    if (!selectors.length) return;
    for (const [id, { info }] of [...(await this.entries())])
      if (!coversPrivate(info?.leftOut, selectors)) await this.remove(id);
  }

  /** What's kept, newest first; nothing on a canvas that keeps none. */
  async list(): Promise<SnapshotInfo[]> {
    if (!this.on) return [];
    const dropped = this.writing.then(() => this.dropUncovered());
    this.writing = dropped.catch(() => {});
    await dropped;
    const entries = [...(await this.entries()).values()];
    const infos = entries.flatMap(({ info, size }) => (info ? [{ ...info, size }] : []));
    return infos.sort((a, b) => b.takenAt - a.takenAt);
  }

  /** The folder as it is; a snapshot whose notes or page don't read right, or are missing, is removed. */
  private async entries(): Promise<Map<string, Entry>> {
    const at = await this.folderTime();
    if (this.cache?.at === at) return this.cache.index;
    const index = this.readFolder();
    this.cache = { at, index };
    await index;
    // Taking out what didn't read right changed the folder: what it is now is what was read.
    if (this.cache?.index === index) await this.ownChange();
    return index;
  }

  /** The folder was changed here, and the index with it. */
  private async ownChange(): Promise<void> {
    const cache = this.cache;
    const at = await this.folderTime();
    if (cache && this.cache === cache) cache.at = at;
  }

  private async folderTime(): Promise<number | null> {
    try {
      return (await fs.stat(this.folder())).mtimeMs;
    } catch {
      return null;
    }
  }

  private async readFolder(): Promise<Map<string, Entry>> {
    const names = await listOwnFolder(this.root, this.folder());
    const ids = [...new Set(names.map((n) => n.replace(/\.(html|json)$/, '')).filter(isId))];
    const read = await inBatches(ids, async (id) => ({ id, ...(await this.notes(id)), size: await this.size(id) }));
    const index = new Map<string, Entry>();
    for (const { id, info, faces, size } of read) {
      if (info && size > 0) index.set(id, { info, size, ...(faces && { faces }) });
      else await this.removeFiles(id);
    }
    return index;
  }

  private async notes(id: string): Promise<Pick<Entry, 'info' | 'faces'>> {
    try {
      const text = await readOwnFile(this.root, this.file(id, 'json'), MAX_INFO_FILE);
      const said: unknown = text === null ? null : JSON.parse(text);
      const info = parseSnapshotInfo(said);
      if (info?.id !== id || snapshotKey(info.page, info.width) !== id) return { info: null };
      const { faces, rules } = said as { faces?: unknown; rules?: unknown };
      if (rules !== RULES) return { info: null };
      return { info, ...(isFaceRules(faces) && { faces }) };
    } catch {
      return { info: null };
    }
  }

  /**
   * What `page` last showed, for making something from it: at this width if there's a snapshot of that, else at the
   * width of the newest one. Null when it has none, this canvas keeps none, or it's too large to read.
   */
  async lastSeen(page: string, width: number): Promise<{ info: SnapshotInfo; html: string; faces?: string } | null> {
    const own = pageKey(page);
    const ofPage = (await this.list()).filter((i) => i.page === own);
    const info = ofPage.find((i) => i.width === width) ?? ofPage[0];
    const html = info && (await this.read(info.id).catch(() => null));
    const faces = info && (await this.entries()).get(info.id)?.faces;
    return info && html ? { info, html, ...(faces && { faces }) } : null;
  }

  /** A snapshot's page, or null if there's none (or this canvas keeps none). Throws `OwnFileTooLarge` for one too large to read. */
  async read(id: string): Promise<string | null> {
    const file = this.file(id, 'html');
    return this.on ? readOwnFile(this.root, file, MAX_SNAPSHOT_FILE) : null;
  }

  async remove(id: string): Promise<void> {
    (await this.entries()).delete(id);
    await this.removeFiles(id);
    await this.ownChange();
  }

  private async removeFiles(id: string): Promise<void> {
    await removeOwnFile(this.root, this.file(id, 'json'));
    await removeOwnFile(this.root, this.file(id, 'html'));
  }

  /**
   * Drop the snapshots no screen on the board would show. Run as the canvas starts, never as a screen is removed: undo
   * can bring a screen back within a session, but not across one.
   */
  async prune(keys: ReadonlySet<string>): Promise<void> {
    if (!this.on) return;
    for (const id of [...(await this.entries()).keys()]) if (!keys.has(id)) await this.remove(id);
  }

  /** The oldest go, other than `keep`, until there are few enough and they fit. */
  private async trim(index: Map<string, Entry>, keep: string): Promise<void> {
    const oldestFirst = [...index].sort(([, a], [, b]) => (a.info?.takenAt ?? 0) - (b.info?.takenAt ?? 0));
    let total = oldestFirst.reduce((sum, [, e]) => sum + e.size, 0);
    let count = oldestFirst.length;
    for (const [id, entry] of oldestFirst) {
      if (total <= this.maxTotal && count <= this.maxCount) break;
      if (id === keep) continue;
      await this.remove(id);
      total -= entry.size;
      count--;
    }
  }

  private async size(id: string): Promise<number> {
    try {
      return (await fs.lstat(this.file(id, 'html'))).size;
    } catch {
      return 0;
    }
  }
}

/** A snapshot's name on disk: its page and width, hashed, so any page makes a plain file name. */
export const snapshotKey = (page: string, width: number): string =>
  `s${createHash('sha256').update(snapshotMatch(page, width)).digest('hex').slice(0, 32)}`;

/** The snapshots a saved board's screens would show, by key; null when there's no board to go by, so nothing is pruned. */
export function snapshotsOn(board: unknown): Set<string> | null {
  const frames = (board as { frames?: unknown } | null)?.frames;
  if (!Array.isArray(frames)) return null;
  const keys = new Set<string>();
  for (const f of frames as { path?: unknown; device?: unknown }[]) {
    if (typeof f?.path !== 'string') continue;
    keys.add(snapshotKey(f.path, deviceByName(typeof f.device === 'string' ? f.device : undefined).width));
  }
  return keys;
}

/**
 * Nothing in a snapshot may run or fetch on its own: no script at all, but the inspector's where there is one, by its
 * hash (`script-src 'none'` otherwise), and a sandbox that gives it an origin of its own that can't navigate anything. Its look may come from the
 * app's origin, as a draft's does, where pictures too big to inline still are, and from Google Fonts, which only sees
 * which fonts are asked for. Another site's stylesheets are inlined as the snapshot is taken (`remoteSheets`). Its links are taken out when it's
 * served, so a click goes nowhere.
 */
export const snapshotCsp = (appOrigin: string, inspectorHash?: string) =>
  [
    "default-src 'none'",
    // Only the inspector that reads, in the page itself and by its hash: no other inline script, no nonce, no address.
    `script-src ${inspectorHash ?? "'none'"}`,
    `style-src 'unsafe-inline' ${appOrigin} https://fonts.googleapis.com`,
    `font-src data: ${appOrigin} https://fonts.gstatic.com`,
    `img-src data: ${appOrigin}`,
    "frame-src 'none'",
    "object-src 'none'",
    "form-action 'none'",
    "base-uri 'none'",
    // Scripts only for the inspector: the origin stays one of its own, so nothing it runs reaches the canvas or the app.
    inspectorHash ? 'sandbox allow-scripts' : 'sandbox',
  ].join('; ');

const NOT_KEPT = (why: string) =>
  `<!doctype html><meta charset="utf-8"><title>No snapshot</title><body style="font:14px/1.5 system-ui;padding:32px;color:#333"><p>${why}</p>`;

async function snapshotToShow(
  files: SnapshotFiles,
  url: string,
  inspector?: SnapshotInspector,
): Promise<{ status: number; body: string; inspected?: boolean }> {
  const id = snapshotId(url);
  try {
    const body = id && (await files.read(id));
    if (body) {
      return { status: 200, ...snapshotPage(body, inspector) };
    }
  } catch (err) {
    if (!(err instanceof OwnFileTooLarge)) throw err;
    return { status: 413, body: NOT_KEPT('This snapshot is too large to show.') };
  }
  return { status: 404, body: NOT_KEPT('There is no snapshot of this screen.') };
}

/** The page to answer with, and whether a board can inspect it. */
export function snapshotPage(html: string, inspector?: SnapshotInspector): { body: string; inspected: boolean } {
  const made = pageShare(html, () => {
    const inspectable = inspector ? inspectableSnapshot(html, inspector) : null;
    return { body: inspectable ?? disarmedSnapshot(html), inspected: inspectable !== null };
  });
  return made.read ? made.value : { body: notGoneThrough(made.by, { snapshot: true }), inspected: false };
}

/** A snapshot as it's served: scripts, handlers, `javascript:` addresses, frames and refreshes out, as for a draft, and `<noscript>` too, with links that go nowhere. */
export function disarmedSnapshot(html: string): string {
  return disarmedDraft(html, { scripts: true, maxTags: MAX_SNAPSHOT_TAGS, snapshot: true });
}

/**
 * Answer a request on the drafts' origin for a snapshot. With `inspector`, a board can select and comment on it: the
 * inspector that only reads is the one script it may run (`snapshotPage.ts`).
 */
export async function serveSnapshot(
  files: SnapshotFiles,
  url: string,
  res: http.ServerResponse,
  appOrigin: string,
  inspector?: SnapshotInspector,
): Promise<void> {
  const { status, body, inspected } = await snapshotToShow(files, url, inspector);
  res
    .writeHead(status, {
      'content-type': 'text/html; charset=utf-8',
      'cache-control': 'no-store',
      'content-security-policy': snapshotCsp(appOrigin, inspected ? inspector?.script.hash : undefined),
      'x-content-type-options': 'nosniff',
      'x-dns-prefetch-control': 'off',
      'referrer-policy': 'no-referrer',
    })
    .end(body);
}
