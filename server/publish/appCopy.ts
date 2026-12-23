// The files of the app a published draft links, copied beside the board: the stylesheets, images and icons it names, and
// what those stylesheets name in turn (images, fonts and the stylesheets they import). The board is a folder of files with no app
// behind it, so a draft that links `/assets/app.css` would show unstyled without them.
//
// Only the app's own files, from the dev server `--target` names on this machine; no query or fragment is carried; each
// is checked by the type the app says it is; and what's copied is bounded (`APP_LIMITS`). An SVG is never a file of its
// own, where a page could open it by its address: one that a stylesheet, an `<img>` or an icon shows goes inside the
// stylesheet or the page as a data address, which is an image there and can't run anything.

import { createHash } from 'node:crypto';
import { isThisMachine } from '../http.ts';
import { appUrl } from './appAddress.ts';
import type { AppFetch, AppRefusal, AppResponse } from './appFetch.ts';
import { type Classified, classify, type Want } from './appTypes.ts';
import { type CssRef, cssRefs, rewriteCss } from './cssRefs.ts';
import { SheetWaits } from './sheetWaits.ts';

export const APP_LIMITS = {
  /** Files copied, in all. */
  files: 100,
  /** Bytes copied, in all. */
  bytes: 20 * 1024 * 1024,
  /** One file's bytes. */
  file: 2 * 1024 * 1024,
  /** An SVG that goes inside a stylesheet or a page. */
  svg: 64 * 1024,
  /** Asks of the app, in all, whatever came of them. */
  asks: 300,
  /** Stylesheets followed by `@import`, one from another, below the one that's linked. */
  imports: 4,
  /** Addresses read in one stylesheet. */
  refsPerSheet: 100,
  /** Reasons given, the rest counted. */
  notices: 8,
};

/** The folder of the board the copies go in, beside `drafts/`. */
export const APP_FOLDER = 'app';

/** Where a copy is written: named for its address, with the extension its type gives. */
const nameFor = (url: string, ext: string) => `${createHash('sha256').update(url).digest('hex').slice(0, 16)}.${ext}`;

type Placed = { name: string } | { data: string };
type Place = Placed | null;
/** Whether an address is written in a draft (so a copy is at `../app/`) or in a copied stylesheet (beside it). */
type From = 'draft' | 'sheet';

const addressOf = (placed: Placed, from: From): string =>
  'data' in placed ? placed.data : from === 'draft' ? `../${APP_FOLDER}/${placed.name}` : placed.name;

const mb = (bytes: number) => `${Math.round((bytes / 1024 / 1024) * 10) / 10} MB`;

/** A picture of a set, got from the app and checked, not yet on the board (setCopy.ts). */
export type Picture = { url: string } & ({ placed: Placed } | { path: string; name: string; bytes: Uint8Array });

export interface AppCopy {
  /** The files to write, by path in the board's folder. */
  files: Map<string, Uint8Array>;
  /** What to tell the person: why something wasn't copied, and what was. */
  notices: string[];
  bytes: number;
  /** The app's path of each file copied, in the order they were copied. */
  paths: string[];
  /** The app's path of each SVG put inside a stylesheet or a page. */
  inlined: string[];
}

/** Whether the app can be reached to copy from, and if not, what to say. */
type Reach = { ok: true; origin: string } | { ok: false; why: string };

function reachOf(target: string | undefined): Reach {
  if (!target || !URL.canParse(target))
    return { ok: false, why: 'no --target was given, so there is no running app to copy them from' };
  const url = new URL(target);
  if (!/^https?:$/.test(url.protocol) || !isThisMachine(url.hostname))
    return { ok: false, why: '--target isn’t a dev server on this machine, so nothing is copied from it' };
  return { ok: true, origin: url.origin };
}

/** One publish's copying: what was asked of the app and what came of it, shared by every draft. */
export class AppCopier {
  readonly files = new Map<string, Uint8Array>();
  private readonly paths: string[] = [];
  private bytes = 0;
  private asks = 0;
  private missed = 0;
  private down = false;
  private importsLeft = 0;
  /** Characters of data addresses written, each time one is. */
  private inlinedSize = 0;
  private readonly inlined: string[] = [];
  private readonly waits = new SheetWaits();
  private readonly notes = new Set<string>();
  private extra = 0;
  private readonly placed = new Map<string, Promise<Place>>();

  constructor(
    private readonly reach: Reach,
    private readonly fetchApp: AppFetch,
  ) {}

  private note(text: string): void {
    if (this.notes.has(text)) return;
    if (this.notes.size >= APP_LIMITS.notices) this.extra++;
    else this.notes.add(text);
  }

  /** The text of the draft's links, to say after: why none were copied, or what wasn't. */
  result(): AppCopy {
    const notices = [...this.notes];
    if (this.extra) notices.push(`…and ${this.extra} more files weren’t copied.`);
    if (this.importsLeft)
      notices.push(`${this.importsLeft} @import more than ${APP_LIMITS.imports} stylesheets deep wasn’t followed.`);
    if (!this.reach.ok && this.missed) {
      notices.unshift(`The drafts link ${this.missed} files of the app, which weren’t copied: ${this.reach.why}.`);
    } else if (this.down) {
      notices.unshift(
        `The app isn’t running at the --target address, so the files the drafts link (${this.missed} not copied) ` +
          'weren’t copied, and those drafts show unstyled.',
      );
    }
    return { files: this.files, notices, bytes: this.bytes, paths: this.paths, inlined: this.inlined };
  }

  /** The address to write for a file of the app named by `value`, or null if it's none of the app's or can't be copied. */
  async address(value: string, want: Want, from: From, base?: string, depth = 0): Promise<string | null> {
    const origin = this.reach.ok ? this.reach.origin : 'http://app.invalid';
    const url = appUrl(value, origin, base);
    if (!url) return null;
    if (!this.reach.ok || this.down) {
      this.missed++;
      return null;
    }
    const placed = await this.place(url, want, depth);
    if (placed && 'data' in placed && !this.roomInline(url, placed.data)) return null;
    return placed && addressOf(placed, from);
  }

  /** The app's file that a set's candidate names; null when it's none of the app's, or nothing can be copied. */
  appFile(value: string): string | null {
    const origin = this.reach.ok ? this.reach.origin : 'http://app.invalid';
    const url = appUrl(value, origin, undefined);
    if (url && (!this.reach.ok || this.down)) this.missed++;
    return url && this.reach.ok && !this.down ? url : null;
  }

  /** The picture at `url`, without putting it on the board; null, and said why, when it can't be copied. */
  async picture(url: string): Promise<Picture | null> {
    const known = this.placed.get(`image:${url}`);
    if (known) {
      const placed = await known;
      return placed && { url, placed };
    }
    const path = new URL(url).pathname;
    const got = await this.get(url, 'image');
    if ('why' in got) return this.skip(path, got.why);
    const kind = classify(got.type, 'image');
    if ('why' in kind) return this.skip(path, kind.why);
    if (kind.kind !== 'svg') return { url, path, name: nameFor(url, kind.ext), bytes: got.bytes };
    const placed = this.inlineSvg(path, got.bytes);
    return placed && { url, placed };
  }

  /** Whether the board has room for all of these together. */
  fits(pictures: Picture[]): boolean {
    const added = new Map(pictures.flatMap((p) => ('bytes' in p ? [[p.name, p.bytes.length] as const] : [])));
    for (const name of added.keys()) if (this.files.has(`${APP_FOLDER}/${name}`)) added.delete(name);
    const bytes = [...added.values()].reduce((sum, n) => sum + n, this.bytes);
    return this.files.size + added.size <= APP_LIMITS.files && bytes <= APP_LIMITS.bytes;
  }

  /** Put a picture on the board and give the address a draft names it by, or null if there's no room. */
  take(picture: Picture): string | null {
    let placed: Place;
    if ('placed' in picture) placed = picture.placed;
    else if (this.files.has(`${APP_FOLDER}/${picture.name}`)) placed = { name: picture.name };
    else placed = this.keep(picture.path, picture.name, picture.bytes);
    if (!placed || ('data' in placed && !this.roomInline(picture.url, placed.data))) return null;
    this.placed.set(`image:${picture.url}`, Promise.resolve(placed));
    return addressOf(placed, 'draft');
  }

  /** A set of sizes was cut down to one of them. */
  cut(path: string): void {
    this.note(`${path}: only the largest that fits of its sizes was copied, to stay within the board’s limits.`);
  }

  /** A data address is written each time it's named, so what they add up to is bounded too. */
  private roomInline(url: string, data: string): boolean {
    if (this.inlinedSize + data.length > APP_LIMITS.bytes) {
      this.skip(new URL(url).pathname, `the SVGs put inside pages would be over ${mb(APP_LIMITS.bytes)} together`);
      return false;
    }
    this.inlinedSize += data.length;
    return true;
  }

  private place(url: string, want: Want, depth: number): Promise<Place> {
    const key = `${want}:${url}`;
    let known = this.placed.get(key);
    if (!known) {
      known = this.fetchAndPlace(url, want, depth);
      this.placed.set(key, known);
    }
    return known;
  }

  private async fetchAndPlace(url: string, want: Want, depth: number): Promise<Place> {
    const path = new URL(url).pathname;
    const got = await this.get(url, want);
    if ('why' in got) return this.skip(path, got.why);
    const kind = classify(got.type, want);
    if ('why' in kind) return this.skip(path, kind.why);
    if (kind.kind === 'css') return this.placeCss(url, got.bytes, kind, depth);
    if (kind.kind === 'svg') return this.inlineSvg(path, got.bytes);
    return this.keep(path, nameFor(url, kind.ext), got.bytes);
  }

  private async get(url: string, want: Want): Promise<AppResponse | AppRefusal> {
    if (this.asks >= APP_LIMITS.asks) return { why: `more than ${APP_LIMITS.asks} files were asked for` };
    this.asks++;
    const got = await this.fetchApp(url, want);
    if ('why' in got && got.down) this.down = true;
    return got;
  }

  private skip(path: string, why: string): null {
    this.missed++;
    this.note(`${path} wasn’t copied: ${why}.`);
    return null;
  }

  /** Write a file out, if the board has room for it. */
  private keep(path: string, name: string, bytes: Uint8Array): Place {
    if (this.files.size >= APP_LIMITS.files)
      return this.skip(path, `the board carries ${APP_LIMITS.files} files of the app at most`);
    if (this.bytes + bytes.length > APP_LIMITS.bytes)
      return this.skip(path, `the files would be over ${mb(APP_LIMITS.bytes)} together`);
    this.bytes += bytes.length;
    this.files.set(`${APP_FOLDER}/${name}`, bytes);
    this.paths.push(path);
    return { name };
  }

  private inlineSvg(path: string, bytes: Uint8Array): Place {
    if (bytes.length > APP_LIMITS.svg)
      return this.skip(path, `an SVG over ${APP_LIMITS.svg / 1024} KB isn’t put inside a page or a stylesheet`);
    if (!this.inlined.includes(path)) this.inlined.push(path);
    return { data: `data:image/svg+xml;base64,${Buffer.from(bytes).toString('base64')}` };
  }

  /** A stylesheet `depth` imports below the linked one, with its addresses pointed at the copies beside it. */
  private async placeCss(url: string, bytes: Uint8Array, kind: Classified, depth: number): Promise<Place> {
    const path = new URL(url).pathname;
    const text = new TextDecoder().decode(bytes);
    const out = await this.rewriteSheet(text, depth + 1, 'sheet', url);
    return this.keep(path, nameFor(url, kind.ext), new TextEncoder().encode(out));
  }

  /** Stylesheet text with each address the app's own, and copyable, pointed at its copy. */
  async rewriteSheet(css: string, depth: number, from: From, base?: string): Promise<string> {
    const refs = cssRefs(css).slice(0, APP_LIMITS.refsPerSheet);
    const to = new Map<number, string>();
    await Promise.all(
      refs.map(async (ref) => {
        const address = await this.refAddress(ref, depth, from, base);
        if (address !== null) to.set(ref.start, address);
      }),
    );
    return rewriteCss(css, (ref) => to.get(ref.start) ?? null);
  }

  /** `depth` is what the stylesheets this one imports are at: 0 for those a draft's own style imports. */
  private async refAddress(ref: CssRef, depth: number, from: From, base?: string): Promise<string | null> {
    if (ref.kind === 'url') return this.address(ref.value, 'asset', from, base, depth);
    if (depth > APP_LIMITS.imports) {
      this.importsLeft++;
      return null;
    }
    return this.roundTo(ref.value, from, base) ?? this.address(ref.value, 'css', from, base, depth);
  }

  /**
   * An import back to a stylesheet that is waiting for this one: its copy's name is known from its address, so it is
   * written without waiting, and the browser ends the circle as it would in the app.
   */
  private roundTo(value: string, from: From, sheet: string | undefined): string | null {
    const url = sheet && this.reach.ok ? appUrl(value, this.reach.origin, sheet) : null;
    if (!url || !sheet || this.waits.wait(sheet, url)) return null;
    return addressOf({ name: nameFor(url, 'css') }, from);
  }
}

/** The copier for this publish: where it may copy from, and how it asks. */
export const appCopier = (target: string | undefined, fetchApp: AppFetch): AppCopier =>
  new AppCopier(reachOf(target), fetchApp);
