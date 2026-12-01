export const INSPECTOR_PATH = '/__canvas/inspector.js';

/**
 * Insert the inspector script tag into an HTML document: right after `<head>`
 * when there is one, else after `<html>`, else at the very start. `shellPort`
 * tells the inspector which origin may switch it on: the canvas's, on the same
 * host (see src/inspector/handshake.ts).
 */
export function injectInspector(html: string, shellPort?: number): string {
  const tag = `<script src="${INSPECTOR_PATH}" data-canvas-inspector`;
  if (html.includes(tag)) return html;
  const port = shellPort === undefined ? '' : ` data-shell-port="${shellPort}"`;
  return atHead(html, `${tag}${port} defer></script>`);
}

/** Put markup first in the document's head: right after `<head>`, else after `<html>`, else at the very start. */
export function atHead(html: string, markup: string): string {
  const at = endOfTag(html, 'head') ?? endOfTag(html, 'html') ?? 0;
  return html.slice(0, at) + markup + html.slice(at);
}

/**
 * Where the first start tag of this name ends, read as a browser's tokenizer reads the page: passing over comments,
 * the attributes of every tag, quoted or not, and the text of elements whose text is never markup. A `<head>` written in
 * an attribute's value is only text; putting markup there would close the value with the markup's own quotes and turn
 * the rest of the value into live markup, past every check made on the page before.
 */
function endOfTag(html: string, name: string): number | null {
  for (let at = html.indexOf('<'); at !== -1; ) {
    const markup = markupAt(html, at);
    if (markup.tag === name) return markup.end;
    const next = markup.tag && RAW_TEXT.has(markup.tag) ? endOfRawText(html, markup.tag, markup.end) : markup.end;
    at = html.indexOf('<', next);
  }
  return null;
}

/** Elements whose content is text up to their own end tag; `plaintext` has no end. */
const RAW_TEXT = new Set([
  'script',
  'style',
  'title',
  'textarea',
  'xmp',
  'iframe',
  'noembed',
  'noframes',
  'noscript',
  'plaintext',
]);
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

/** Where the text of a raw-text element ends: at its end tag, or the end of the page. */
function endOfRawText(html: string, tag: string, from: number): number {
  if (tag === 'plaintext') return html.length;
  const close = new RegExp(`</${tag}[${WHITESPACE}/>]`, 'gi');
  close.lastIndex = from;
  return close.exec(html)?.index ?? html.length;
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
