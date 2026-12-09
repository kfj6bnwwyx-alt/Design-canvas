// A page's stylesheets as text, for a last-seen snapshot (pageSerialize.ts): read through the CSSOM, so rules a script
// added (CSS-in-JS often writes no text at all) are kept, and the addresses in them are made whole, since the snapshot
// is served from another origin and another path.

import { isOwnSheet } from './embedShield.ts';

/** `url(...)` in CSS, quoted or not. A data URL with a `)` in it is left alone, as are the rest of them. */
const URL_IN_CSS = /url\(\s*(['"]?)([^'")]*)\1\s*\)/gi;

/** An address made whole against `base`, or as it was if it can't be. Data and blob addresses stay as they are. */
export function wholeUrl(url: string, base: string): string {
  const trimmed = url.trim();
  if (!trimmed || /^(data|blob|about):/i.test(trimmed) || trimmed.startsWith('#')) return url;
  try {
    return new URL(trimmed, base).href;
  } catch {
    return url;
  }
}

/** CSS with every `url()` in it made whole against `base`. */
export function wholeUrlsInCss(css: string, base: string): string {
  return css.replace(URL_IN_CSS, (match, _quote: string, url: string) => {
    const whole = wholeUrl(url, base);
    return whole === url ? match : `url("${whole.replace(/["\\\n]/g, (c) => `\\${c === '\n' ? 'a ' : c}`)}")`;
  });
}

/** A `</style` in a rule would close the element it's written into. */
const keptInStyle = (css: string) => css.replace(/<\/(style)/gi, '<\\/$1');

function rulesText(sheet: CSSStyleSheet, base: string, depth: number): string {
  const out: string[] = [];
  for (const rule of Array.from(sheet.cssRules)) {
    const imported = importedText(rule, base, depth);
    out.push(imported ?? rule.cssText);
  }
  return wholeUrlsInCss(out.join('\n'), sheet.href ?? base);
}

/** An `@import`'s rules in its place, if they can be read; `null` to keep the rule as it is. */
function importedText(rule: CSSRule, base: string, depth: number): string | null {
  if (depth > 4 || !('styleSheet' in rule) || !('media' in rule)) return null;
  const sheet = (rule as CSSImportRule).styleSheet;
  if (!sheet) return null;
  const text = sheetText(sheet, base, depth + 1);
  if (text === null) return null;
  const media = (rule as CSSImportRule).media.mediaText;
  return media && media !== 'all' ? `@media ${media} {\n${text}\n}` : text;
}

/**
 * A stylesheet's rules as text, ready to go between `<style>` tags, or null when it can't be read: another origin's,
 * without CORS, or one still loading.
 */
export function sheetText(sheet: CSSStyleSheet, base: string, depth = 0): string | null {
  try {
    return keptInStyle(rulesText(sheet, base, depth));
  } catch {
    return null;
  }
}

/** Constructed stylesheets adopted by a document or shadow root, each as a `<style>` element's markup. */
export function adoptedStyles(root: Document | ShadowRoot, base: string): string {
  const sheets = root.adoptedStyleSheets ?? [];
  return sheets
    .filter((sheet) => !isOwnSheet(sheet))
    .map((sheet) => sheetText(sheet, base))
    .filter((text): text is string => text !== null)
    .map((text) => `<style data-canvas-adopted>${text}</style>`)
    .join('');
}

/** How another site's stylesheet is fetched: its text, or null; a test stands in for it. */
export type ReadSheet = (url: string, signal: AbortSignal) => Promise<string | null>;

export interface RemoteSheetOptions {
  read?: ReadSheet;
  /** Whether a `<link>`'s rules can't be read in the page: another site's, without `crossorigin`. */
  unreadable?: (link: HTMLLinkElement) => boolean;
  /** The most one sheet, and all of them, may take, in characters; and how long they may take to come. */
  each?: number;
  total?: number;
  wait?: number;
}

/** A CDN's stylesheet is often 200 KB (Bootstrap's); a page seldom has more than a few. */
const MOST_SHEET = 600_000;
const MOST_SHEETS = 1_000_000;
const MOST_SHEET_WAIT = 3000;
const MOST_LINKS = 20;

/** Another site's stylesheet, if it allows being read (CORS) and is CSS; no cookies go with it. */
export const fetchSheet: ReadSheet = async (url, signal) => {
  try {
    const res = await fetch(url, { mode: 'cors', credentials: 'omit', cache: 'force-cache', signal });
    if (!res.ok || !(res.headers.get('content-type') ?? '').includes('text/css')) return null;
    return await res.text();
  } catch {
    return null;
  }
};

/** `read`, fetching each address once: a stylesheet that couldn't be read is not asked for again for every snapshot. */
export function rememberedSheets(read: ReadSheet): ReadSheet {
  const seen = new Map<string, Promise<string | null>>();
  return (url, signal) => {
    let found = seen.get(url);
    if (!found) {
      if (seen.size >= 100) seen.clear();
      found = read(url, signal);
      seen.set(url, found);
    }
    return found;
  };
}

const pageSheets = rememberedSheets(fetchSheet);

function cantRead(link: HTMLLinkElement): boolean {
  if (!link.sheet) return false; // Not applied: nothing to keep.
  try {
    void link.sheet.cssRules;
    return false;
  } catch {
    return true;
  }
}

/**
 * Stylesheets from another site (a CDN's Bootstrap, Google Fonts) that the page can't read but that allow being
 * fetched, as text to put in their place, by element: a snapshot can't load them from where it's served. Within limits
 * of size and time; those past them stay links, which the snapshot doesn't load.
 */
export async function remoteSheets(doc: Document, o: RemoteSheetOptions = {}): Promise<Map<Element, string>> {
  const { read = pageSheets, unreadable = cantRead, each = MOST_SHEET, total = MOST_SHEETS } = o;
  const links = [...doc.querySelectorAll<HTMLLinkElement>('link[rel~="stylesheet" i][href]')]
    .filter((link) => /^https?:/i.test(link.href) && unreadable(link))
    .slice(0, MOST_LINKS);
  const stop = new AbortController();
  const timer = setTimeout(() => stop.abort(), o.wait ?? MOST_SHEET_WAIT);
  const texts = await Promise.all(links.map((link) => read(link.href, stop.signal).catch(() => null)));
  clearTimeout(timer);
  const out = new Map<Element, string>();
  let left = total;
  links.forEach((link, i) => {
    const text = texts[i];
    if (text === null || text === undefined || text.length > each || text.length > left) return;
    out.set(link, keptInStyle(wholeUrlsInCss(text, link.href)));
    left -= text.length;
  });
  return out;
}
