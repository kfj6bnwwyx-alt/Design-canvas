export const INSPECTOR_PATH = '/__canvas/inspector.js';
/** What runs before the page's own scripts, to hold its animation frames (src/inspector/early.ts). */
export const EARLY_PATH = '/__canvas/early.js';

/**
 * Insert the inspector script tag into an HTML document: right after `<head>`
 * when there is one, else after `<html>`, else at the very start. `shellPort`
 * tells the inspector which origin may switch it on: the canvas's, on the same
 * host (see src/inspector/handshake.ts). With `early`, the early script goes
 * first, without `defer` or `async`, so it runs before any script of the page's;
 * a draft runs no scripts of its own, so it has no use for it.
 */
export function injectInspector(html: string, shellPort?: number, { early = false } = {}): string {
  const tag = `<script src="${INSPECTOR_PATH}" data-canvas-inspector`;
  if (html.includes(tag)) return html;
  const port = shellPort === undefined ? '' : ` data-shell-port="${shellPort}"`;
  const first = early ? `<script src="${EARLY_PATH}" data-canvas-early></script>` : '';
  return atHead(html, `${first}${tag}${port} defer></script>`);
}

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

/**
 * Where markup goes first in the head of `html`, the start of a page still coming in, or null when what comes next
 * could still change that. Whatever it returns, the whole page would give too (`atHead`).
 */
export function headSpotSoFar(html: string): number | null {
  return new HeadScanner().scan(html, false);
}

function headSpot(html: string): number {
  return new HeadScanner().scan(html, true) ?? 0;
}

/** Past the end of what's come in, for telling a tag that's ended from one that's still coming. */
const MORE = ' x';

/**
 * Finding the place for markup first in the head of a page that comes in a piece at a time. Each `scan` is given the
 * page so far, the last one's and more, and goes on from where the last one settled, so the work grows with the page,
 * however it's split.
 */
export class HeadScanner {
  /** What's been read: where markup would go so far, and whether that's inside `<html>`. */
  private readonly spot = { after: 0, inHtml: false };
  /** Read up to here: everything before is markup passed over, or space. */
  private at = -1;
  /** A tag or comment at this `<`, cut off where the page ended, and how far that was. */
  private cut = { lt: -1, to: 0 };

  /** Where markup goes in `html`, or null if what comes next could change that (unless `complete`). */
  scan(html: string, complete: boolean): number | null {
    if (this.at === -1) {
      // Part of a byte-order mark, which more bytes would make one.
      if (!complete && html.length < 3 && '\xEF\xBB\xBF'.startsWith(html)) return null;
      this.spot.after = this.at = BOM.exec(html)?.[0].length ?? 0;
    }
    for (;;) {
      const step = this.step(html, complete);
      if (step !== undefined) return step;
    }
  }

  /** Read one more piece of markup: where markup goes, null for not yet, or undefined to read on. */
  private step(html: string, complete: boolean): number | null | undefined {
    const lt = html.indexOf('<', this.at);
    const textEnd = lt === -1 ? html.length : lt;
    // Text first is the body's: the head is already behind.
    if (html.slice(this.at, textEnd).trim()) return this.spot.after;
    this.at = textEnd;
    if (lt === -1) return complete ? this.spot.after : null;
    if (!complete && this.stillCut(html, lt)) return null;
    const markup = markupAt(html, lt);
    const found = passOver(html, lt, markup, this.spot);
    if (found !== null) return found;
    this.at = markup.end;
    return undefined;
  }

  /** Whether the tag or comment at `lt` is cut off where the page so far ends, so more could make it another. */
  private stillCut(html: string, lt: number): boolean {
    // Every one ends at a `>`, and a comment at `-->` or `--!>`: none has come since it was last found cut off.
    if (this.cut.lt === lt && !endSince(html, lt, this.cut.to)) {
      this.cut.to = html.length;
      return true;
    }
    const cut = lt >= html.length - 2 || (markupAt(html, lt).end >= html.length && endsPast(html, lt));
    this.cut = cut ? { lt, to: html.length } : { lt: -1, to: 0 };
    return cut;
  }
}

/** Whether what came in from `from` on could end the tag or comment at `lt`. */
function endSince(html: string, lt: number, from: number): boolean {
  if (!html.startsWith('<!--', lt) || from < lt + 6) return html.indexOf('>', from) !== -1;
  const close = /--!?>/g;
  close.lastIndex = from - 3;
  return close.test(html);
}

/** Whether the markup at `lt`, read as if more came after the page so far, would go on past its end. */
const endsPast = (html: string, lt: number) => markupAt(html.slice(lt) + MORE, 0).end > html.length - lt;

/** Where the markup goes, once `markup` (at `lt`) settles it; null to read on. */
function passOver(
  html: string,
  lt: number,
  markup: { tag?: string; end: number },
  spot: { after: number; inHtml: boolean },
) {
  if (markup.tag === 'head') return markup.end;
  if (markup.tag === 'html') {
    // A second <html> only adds its attributes to the first, so the head can still come after it.
    if (!spot.inHtml) spot.after = markup.end;
    spot.inHtml = true;
    return null;
  }
  if (markup.tag || !isMarkup(html, lt)) return spot.after;
  if (!spot.inHtml && /^<!doctype/i.test(html.slice(lt, lt + 9))) spot.after = markup.end;
  return null;
}

/**
 * A comment, doctype, end tag or processing instruction, rather than a `<` that's only text. `</` with no tag name
 * (`</>`, `</ x>`) is passed over by the browser too, or read as a comment: neither puts anything in the page.
 */
const isMarkup = (html: string, at: number) => /^<[!?/]/.test(html.slice(at, at + 2));

const LETTER = /[a-z]/i;
const WHITESPACE = '\t\n\f\r ';

/** One `<…>` at `at`: a start tag's name, lowercased, and where it all ends. */
function markupAt(html: string, at: number): { tag?: string; end: number } {
  if (html.startsWith('<!--', at)) return { end: endOfComment(html, at + 4) };
  const next = html[at + 1] ?? '';
  if (next === '/' && LETTER.test(html[at + 2] ?? '')) return { end: endOfAttributes(html, endOfName(html, at + 2)) };
  if (next === '!' || next === '?' || next === '/') return { end: afterNext(html, '>', at) };
  if (!LETTER.test(next)) return { end: at + 1 };
  const nameEnd = endOfName(html, at + 1);
  return { tag: html.slice(at + 1, nameEnd).toLowerCase(), end: endOfAttributes(html, nameEnd) };
}

const afterNext = (html: string, text: string, from: number) => {
  const i = html.indexOf(text, from);
  return i === -1 ? html.length : i + text.length;
};

const NAME_END = new RegExp(`[${WHITESPACE}/>]`, 'g');
function endOfName(html: string, from: number): number {
  NAME_END.lastIndex = from;
  return NAME_END.exec(html)?.index ?? html.length;
}

/** `<!-->` and `<!--->` end at once; otherwise at `-->`, or `--!>`. */
function endOfComment(html: string, from: number): number {
  if (html.startsWith('>', from)) return from + 1;
  if (html.startsWith('->', from)) return from + 2;
  const close = /--!?>/g;
  close.lastIndex = from;
  const m = close.exec(html);
  return m ? m.index + m[0].length : html.length;
}

/** An attribute, or the space and slashes before one: a name, then `=` and a value in quotes, or none, or no value. */
const ATTRIBUTE = new RegExp(
  `[${WHITESPACE}/]*=?[^${WHITESPACE}/>=]*(?:[${WHITESPACE}]*=[${WHITESPACE}]*(?:"[^"]*"?|'[^']*'?|[^${WHITESPACE}>]*))?`,
  'y',
);

/** Just past the `>` that ends a tag whose attributes start at `from`. */
function endOfAttributes(html: string, from: number): number {
  let at = from;
  while (at < html.length && html[at] !== '>') {
    ATTRIBUTE.lastIndex = at;
    const length = ATTRIBUTE.exec(html)?.[0].length ?? 0;
    at += length || 1;
  }
  return Math.min(at + 1, html.length);
}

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
  return html.replace(new RegExp(`(<a\\b[^>]*?\\shref=["'])${escaped}(?=[/"'])`, 'gi'), '$1');
}
