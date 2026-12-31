// A page's stylesheets as text, for a last-seen snapshot (pageSerialize.ts): read through the CSSOM, so rules a script
// added (CSS-in-JS often writes no text at all) are kept, and the addresses in them are made whole, since the snapshot
// is served from another origin and another path.

import { mapCssUrls, type RawCss } from './cssUrls.ts';
import { isOwnSheet } from './embedShield.ts';

/** What a snapshot puts in place of what a stylesheet points at, so that nothing is asked for (pageFonts.ts, pageBackgrounds.ts). */
export interface CssAssets {
  /** What to write in place of `url()` of an address (made whole) that has a copy as data, if there is one. */
  data?: (address: string) => RawCss | undefined;
  /** An `@font-face` rule as it is written: its text, null to leave it out, undefined to keep it as it is. */
  face?: (rule: CSSFontFaceRule, base: string) => string | null | undefined;
  /** The rules of an `@import` the page can't read, fetched by its address. */
  imported?: (address: string) => CSSStyleSheet | undefined;
  /** Any other rule as it is written (privateRules.ts), when it isn't as it stands. */
  rule?: (rule: CSSRule) => string;
}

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
export function wholeUrlsInCss(css: string, base: string, data?: CssAssets['data']): string {
  return mapCssUrls(css, (url) => {
    const whole = wholeUrl(url, base);
    return data?.(whole) ?? (whole === url ? null : whole);
  });
}

/** A `</style` in a rule would close the element it's written into. */
const keptInStyle = (css: string) => css.replace(/<\/(style)/gi, '<\\/$1');

function rulesText(sheet: CSSStyleSheet, base: string, depth: number, assets?: CssAssets): string {
  const out: string[] = [];
  const own = sheet.href ?? base;
  for (const rule of Array.from(sheet.cssRules)) {
    const imported = importedText(rule, base, depth, assets);
    out.push(imported ?? ruleText(rule, own, assets));
  }
  return wholeUrlsInCss(out.join('\n'), own, assets?.data);
}

/** A rule as text, an `@font-face` as the snapshot is to have it (`assets.face`); an empty one is left out. */
function ruleText(rule: CSSRule, base: string, assets?: CssAssets): string {
  if (assets?.face && rule.type === 5) {
    const text = assets.face(rule as CSSFontFaceRule, base);
    if (text !== undefined) return text ?? '';
  }
  return assets?.rule ? assets.rule(rule) : rule.cssText;
}

/** An `@import`'s rules in its place, if they can be read; `null` to keep the rule as it is. */
function importedText(rule: CSSRule, base: string, depth: number, assets?: CssAssets): string | null {
  if (depth > 4 || !('styleSheet' in rule) || !('media' in rule)) return null;
  const imported = rule as CSSImportRule;
  const sheet = imported.styleSheet;
  const text = sheet ? sheetText(sheet, base, depth + 1, assets) : null;
  const href = wholeUrl(imported.href, rule.parentStyleSheet?.href ?? base);
  const fetched = text === null ? assets?.imported?.(href) : undefined;
  const found = text ?? (fetched ? sheetText(fetched, href, depth + 1, assets) : null);
  if (found === null) return null;
  const media = imported.media.mediaText;
  return media && media !== 'all' ? `@media ${media} {\n${found}\n}` : found;
}

/**
 * A stylesheet's rules as text, ready to go between `<style>` tags, or null when it can't be read: another origin's,
 * without CORS, or one still loading.
 */
export function sheetText(sheet: CSSStyleSheet, base: string, depth = 0, assets?: CssAssets): string | null {
  try {
    return keptInStyle(rulesText(sheet, base, depth, assets));
  } catch {
    return null;
  }
}

/** Constructed stylesheets adopted by a document or shadow root, each as a `<style>` element's markup. */
export function adoptedStyles(root: Document | ShadowRoot, base: string, assets?: CssAssets): string {
  const sheets = root.adoptedStyleSheets ?? [];
  return sheets
    .filter((sheet) => !isOwnSheet(sheet))
    .map((sheet) => sheetText(sheet, base, 0, assets))
    .filter((text): text is string => text !== null)
    .map((text) => `<style data-canvas-adopted>${text}</style>`)
    .join('');
}

/** How another site's stylesheet is fetched: its text, or null; a test stands in for it. */
type ReadSheet = (url: string, signal: AbortSignal) => Promise<string | null>;

interface RemoteSheetOptions {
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
const fetchSheet: ReadSheet = async (url, signal) => {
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

/** A stylesheet's text by its address, fetched once. */
export const pageSheets = rememberedSheets(fetchSheet);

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
