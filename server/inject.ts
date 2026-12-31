import { type Markup, MarkupReader } from './markupRead.ts';

export const INSPECTOR_PATH = '/__canvas/inspector.js';
/** What runs before the page's own scripts, to hold its animation frames (src/inspector/early.ts). */
export const EARLY_PATH = '/__canvas/early.js';

/**
 * Insert the inspector script tag into an HTML document: right after `<head>`
 * when there is one, else after `<html>`, else at the very start. `shellPort`
 * tells the inspector which origin may switch it on: the canvas's, on the same
 * host (see src/inspector/handshake.ts). With `early`, the early script goes
 * first, without `defer` or `async`, so it runs before any script of the page's;
 * a draft runs no scripts of its own, so it has no use for it. `reviewed` is the origin of a site under review. An error `status` (400 or more) is marked on the tag,
 * so no snapshot is taken of the page where the browser can't say (src/inspector/brokenPage.ts).
 */
export function injectInspector(
  html: string,
  shellPort?: number,
  { early = false, status, reviewed }: { early?: boolean; status?: number; reviewed?: string } = {},
): string {
  const at = headSpot(html);
  if (html.startsWith(OURS, at)) return html;
  const port = shellPort === undefined ? '' : ` data-shell-port="${shellPort}"`;
  const failed = status !== undefined && status >= 400 ? ` data-page-status="${status}"` : '';
  // A site under review gets the early script only to keep its own scripts in the canvas (src/inspector/keepInCanvas.ts).
  const review = reviewed ? ` data-review-origin="${reviewed}"` : '';
  const first = early || reviewed ? `<script src="${EARLY_PATH}" data-canvas-early${review}></script>` : '';
  const tag = `${first}<script src="${INSPECTOR_PATH}" data-canvas-inspector${port}${failed} defer></script>`;
  return html.slice(0, at) + tag + html.slice(at);
}

/**
 * The start of the canvas's scripts. A page that has them where they'd go already, from a canvas in front of this one,
 * is left as it is: only there, as a page coming in a piece at a time can be checked too. Anywhere else they're the
 * page's own text, or would run after the page's first scripts; a second set does no harm, as each runs only once.
 */
export const OURS = '<script src="/__canvas/';

/**
 * Put markup first in the document's head, as a browser builds it: right after `<head>` when that's the first tag
 * (after `<html>`), else after `<html>`, else after the doctype, else at the start; a byte-order mark stays first. A
 * `<head>` anywhere later (after a script, in the body, in an SVG) isn't the document's, and markup after it would run
 * after whatever came before.
 */
export function atHead(html: string, markup: string): string {
  const at = headSpot(html);
  return html.slice(0, at) + markup + html.slice(at);
}

/** A byte-order mark, as text or as UTF-8 bytes read one per character (as the proxy reads a page). */
const BOM = /^(?:\uFEFF|\xEF\xBB\xBF)/;

function headSpot(html: string): number {
  return new HeadScanner().scan(html, true) ?? 0;
}

/**
 * Finding the place for markup first in the head of a page that comes in a piece at a time. Each `scan` is given the
 * next piece, and reads on from where the last one stopped, inside a tag or comment cut off too, holding only what it
 * hasn't read: each character is read once, however the page is split. Places are counted from the page's start.
 */
export class HeadScanner {
  /** What's been read: where markup would go so far, and whether that's inside `<html>`. */
  private readonly spot = { after: 0, inHtml: false };
  /** What's come in and not been read yet, and where in the page it starts. */
  private unread = '';
  private at = 0;
  private begun = false;
  /** The markup being read, and where its `<` is. */
  private reader: MarkupReader | null = null;
  private lt = 0;
  /** The place, once found: whatever comes next, it's that. */
  private found: number | null = null;

  /** Where markup goes, given the next piece of the page, or null if what comes next could change that (unless `complete`). */
  scan(piece: string, complete: boolean): number | null {
    if (this.found !== null) return this.found;
    this.unread += piece;
    if (!this.begun && !this.begin(complete)) return null;
    for (;;) {
      const step = this.step(complete);
      if (step === null) return null;
      if (step !== undefined) {
        this.found = step;
        return step;
      }
    }
  }

  /** Past a byte-order mark at the start; false while more bytes could make one. */
  private begin(complete: boolean): boolean {
    const text = this.unread;
    if (!complete && text.length < 3 && '\xEF\xBB\xBF'.startsWith(text)) return false;
    const bom = BOM.exec(text)?.[0].length ?? 0;
    this.spot.after = this.at = bom;
    this.unread = text.slice(bom);
    this.begun = true;
    return true;
  }

  /** Read one more piece of markup: where markup goes, null for not yet, or undefined to read on. */
  private step(complete: boolean): number | null | undefined {
    if (!this.reader) {
      const before = this.toMarkup(complete);
      if (before !== undefined) return before;
    }
    const reader = this.reader as MarkupReader;
    const end = reader.push(this.unread);
    if (end === -1) {
      this.read(this.unread.length);
      if (!complete) return null;
    } else this.read(this.lt + end - this.at);
    this.reader = null;
    return passOver(reader.markup(), this.at, this.spot) ?? undefined;
  }

  /** Over space to the next `<`, and start reading it: undefined, or what to return when there's none. */
  private toMarkup(complete: boolean): number | null | undefined {
    const lt = this.unread.indexOf('<');
    // Text first is the body's: the head is already behind.
    if ((lt === -1 ? this.unread : this.unread.slice(0, lt)).trim()) return this.spot.after;
    if (lt === -1) {
      this.read(this.unread.length);
      return complete ? this.spot.after : null;
    }
    this.read(lt);
    this.reader = new MarkupReader();
    this.lt = this.at;
    return undefined;
  }

  /** Pass over the next `length` characters. */
  private read(length: number) {
    this.at += length;
    this.unread = this.unread.slice(length);
  }
}

/** Where the markup goes, once `markup`, ending at `end`, settles it; null to read on. */
function passOver(markup: Markup, end: number, spot: { after: number; inHtml: boolean }) {
  if (markup.tag === 'head') return end;
  if (markup.tag === 'html') {
    // A second <html> only adds its attributes to the first, so the head can still come after it.
    if (!spot.inHtml) spot.after = end;
    spot.inHtml = true;
    return null;
  }
  if (markup.tag || !isMarkup(markup.start)) return spot.after;
  if (!spot.inHtml && /^<!doctype/i.test(markup.start)) spot.after = end;
  return null;
}

/**
 * A comment, doctype, end tag or processing instruction, rather than a `<` that's only text. `</` with no tag name
 * (`</>`, `</ x>`) is passed over by the browser too, or read as a comment: neither puts anything in the page.
 */
const isMarkup = (start: string) => /^<[!?/]/.test(start);

/**
 * Only inject into page loads (top-level or iframe documents), not into HTML
 * fetched by the app's own code (htmx partials, `fetch('/fragment')`, …).
 */
export function wantsInjection(headers: Record<string, string | string[] | undefined>): boolean {
  const dest = headers['sec-fetch-dest'];
  if (typeof dest === 'string') return dest === 'document' || dest === 'iframe';
  const accept = headers.accept;
  return typeof accept === 'string' && accept.includes('text/html');
}

/**
 * A deployed site's pages often link to themselves by full URL, which would take a screen out of the canvas and away
 * from its inspector. Point those links at the current origin.
 */
export function localizeLinks(html: string, origin: string): string {
  const escaped = origin.replace(/[.*+?^${}()|[\]\\]/g, '\\$&');
  const own = new RegExp(`(\\shref=["'])${escaped}(?=[/"'])`, 'i');
  // A tag at a time, so that each is gone over once, however many `<a` never end.
  return html.replace(/<a\b[^>]*/gi, (tag) => tag.replace(own, '$1'));
}
