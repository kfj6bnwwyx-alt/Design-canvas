// The files of the app a published draft links, copied beside the board: the stylesheets, images and icons it names, and
// what those stylesheets name in turn (images and fonts, one level down). The board is a folder of files with no app
// behind it, so a draft that links `/assets/app.css` would show unstyled without them.
//
// Only the app's own files, from the dev server `--target` names on this machine; no query or fragment is carried; each
// is checked by the type the app says it is; and what's copied is bounded (`APP_LIMITS`). An SVG is never a file of its
// own, where a page could open it by its address: one that a stylesheet shows as a background goes inside it as a data
// address, which is an image there and can't run anything.

import { createHash } from 'node:crypto';
import { isPrivateHost } from './addresses.ts';
import { appUrl } from './appAddress.ts';
import type { AppFetch, AppRefusal, AppResponse } from './appFetch.ts';
import { type Classified, classify, type Want } from './appTypes.ts';
import { type CssRef, cssRefs, rewriteCss } from './cssRefs.ts';

export const APP_LIMITS = {
  /** Files copied, in all. */
  files: 100,
  /** Bytes copied, in all. */
  bytes: 20 * 1024 * 1024,
  /** One file's bytes. */
  file: 2 * 1024 * 1024,
  /** An SVG that goes inside a stylesheet. */
  svg: 64 * 1024,
  /** Asks of the app, in all, whatever came of them. */
  asks: 300,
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

export interface AppCopy {
  /** The files to write, by path in the board's folder. */
  files: Map<string, Uint8Array>;
  /** What to tell the person: why something wasn't copied, and what was. */
  notices: string[];
  bytes: number;
  /** The app's path of each file copied, in the order they were copied. */
  paths: string[];
}

/** Whether the app can be reached to copy from, and if not, what to say. */
type Reach = { ok: true; origin: string } | { ok: false; why: string };

function reachOf(target: string | undefined): Reach {
  if (!target || !URL.canParse(target))
    return { ok: false, why: 'no --target was given, so there is no running app to copy them from' };
  const url = new URL(target);
  if (!/^https?:$/.test(url.protocol) || !isPrivateHost(url.hostname))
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
    if (this.importsLeft) notices.push(`${this.importsLeft} @import in a copied stylesheet wasn’t followed.`);
    if (!this.reach.ok && this.missed) {
      notices.unshift(`The drafts link ${this.missed} files of the app, which weren’t copied: ${this.reach.why}.`);
    } else if (this.down) {
      notices.unshift(
        `The app isn’t running at the --target address, so the files the drafts link (${this.missed} not copied) ` +
          'weren’t copied, and those drafts show unstyled.',
      );
    }
    return { files: this.files, notices, bytes: this.bytes, paths: this.paths };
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
    return placed && addressOf(placed, from);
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
      return this.skip(path, `an SVG over ${APP_LIMITS.svg / 1024} KB isn’t put inside a stylesheet`);
    return { data: `data:image/svg+xml;base64,${Buffer.from(bytes).toString('base64')}` };
  }

  /**
   * A stylesheet, with the addresses in it pointed at the copies beside it. It's one level down from a draft, so what
   * it names is the last level: the images and fonts, not another stylesheet.
   */
  private async placeCss(url: string, bytes: Uint8Array, kind: Classified, depth: number): Promise<Place> {
    const path = new URL(url).pathname;
    if (depth > 0) return this.skip(path, 'a stylesheet that a stylesheet imports isn’t followed');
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

  private async refAddress(ref: CssRef, depth: number, from: From, base?: string): Promise<string | null> {
    if (ref.kind === 'url') return this.address(ref.value, 'asset', from, base, depth);
    // What a copied stylesheet imports would be a third level: a draft's stylesheet is the second.
    if (depth > 0) {
      this.importsLeft++;
      return null;
    }
    return this.address(ref.value, 'css', from, base, depth);
  }
}

/** The copier for this publish: where it may copy from, and how it asks. */
export const appCopier = (target: string | undefined, fetchApp: AppFetch): AppCopier =>
  new AppCopier(reachOf(target), fetchApp);
