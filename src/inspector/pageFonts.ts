// The fonts a last-seen snapshot carries (SPEC.md, "Last-seen snapshots"). A snapshot is sandboxed with an origin of its
// own and some browsers refuse every request it makes, so a face it uses has to be in it. Only the faces the page is
// using go in (`document.fonts`, the ones that are loaded), each as the one file its rule offers, woff2 first, as data,
// if the file can be fetched (the app's own, or with CORS: Google Fonts allows it) and fits the 600 KB of fonts, the
// smallest first. The rules are found in every sheet the page has, in its open shadow roots, in another site's
// stylesheet the snapshot writes in as text, and in an `@import` the page can't read (Google Fonts by `@import`), which is
// fetched, so these are written in as the faces used and nothing is requested. Unused faces are left out and
// sent beside it (`unused`), for a draft made of the page; a face used but not carried stays as it was.

import { isFaceRules, MAX_SNAPSHOT_FACES, MAX_SNAPSHOT_FONTS } from '../shared/snapshots.ts';
import { isOwnSheet } from './embedShield.ts';
import {
  chooseFaces,
  type FaceDescriptor,
  type FaceInfo,
  type FaceSource,
  faceId,
  faceSources,
  faceText,
  sniffFont,
  sourceOrder,
  type Taken,
  unusedFaces,
  withinBudget,
} from './fontFaces.ts';
import { openRootsIn } from './openRoots.ts';
import { type CssAssets, pageSheets, sheetText, wholeUrl, wholeUrlsInCss } from './pageSheets.ts';

/** How a font file is read, as data and the format it is; a test stands in for it. */
export type ReadFont = (url: string, signal: AbortSignal) => Promise<{ data: string; format: string } | null>;
type ReadSheet = (url: string, signal: AbortSignal) => Promise<string | null>;

/** The most a single file may be, in bytes (before it is written as text). */
const MOST_FILE = 450_000;
const MOST_FACES = 60;
const MOST_IMPORTS = 10;
const FONT_WAIT = 3000;
/** How many of a face's files are tried, in order, before it is given up. */
const TRIES = 3;

/** The data of a font file in bytes as base64, without building one huge string argument. */
function base64(bytes: Uint8Array): string {
  let text = '';
  for (let i = 0; i < bytes.length; i += 0x8000) text += String.fromCharCode(...bytes.subarray(i, i + 0x8000));
  return btoa(text);
}

/** A font file with CORS (no cookies): the app's own always allows it. */
const fetchFont: ReadFont = async (url, signal) => {
  try {
    const res = await fetch(url, { mode: 'cors', credentials: 'omit', cache: 'force-cache', signal });
    if (!res.ok) return null;
    const bytes = new Uint8Array(await res.arrayBuffer());
    const kind = bytes.length <= MOST_FILE ? sniffFont(bytes) : null;
    return kind ? { data: `data:${kind.mime};base64,${base64(bytes)}`, format: kind.format } : null;
  } catch {
    return null;
  }
};

const FILES = 200;

/** `read`, fetching each address once, a failure too: a file the cache won't hold isn't fetched for every snapshot. */
export function rememberedFonts(read: ReadFont): ReadFont {
  const seen = new Map<string, Promise<{ data: string; format: string } | null>>();
  return (url, signal) => {
    let found = seen.get(url);
    if (!found) {
      if (seen.size >= FILES) seen.clear();
      found = read(url, signal);
      seen.set(url, found);
    }
    return found;
  };
}

const pageFontFiles = rememberedFonts(fetchFont);

/** A rule with the pieces choosing needs. */
interface Face extends FaceInfo {
  rule: CSSFontFaceRule;
  sources: FaceSource[];
  /** What its addresses are read against. */
  base: string;
}

/** What a rule is, as `FaceDescriptor`, from its own declarations. */
export function descriptorOf(read: (name: string) => string): FaceDescriptor {
  return {
    family: read('font-family'),
    weight: read('font-weight'),
    style: read('font-style'),
    range: read('unicode-range'),
  };
}

function faceOf(rule: CSSFontFaceRule, base: string): Face {
  const read = (name: string) => rule.style.getPropertyValue(name);
  const sources = faceSources(read('src'), base);
  const id = faceId(descriptorOf(read));
  return { rule, sources, base, id, key: `${id}|${sources.map((s) => s.url).join(',')}` };
}

/** The keys a rule is told apart by at the time the page is written out (`CssAssets.face`). */
export const ruleKey = (rule: CSSFontFaceRule, base: string): string => faceOf(rule, base).key;

const isFaceRule = (rule: CSSRule): rule is CSSFontFaceRule => rule.type === 5;
const isImportRule = (rule: CSSRule): rule is CSSImportRule => rule.type === 3;

interface Found {
  faces: Face[];
  /** Imports the page couldn't read, by address. */
  unread: string[];
}

function walk(sheet: CSSStyleSheet, base: string, found: Found, depth = 0): void {
  let rules: CSSRule[];
  try {
    rules = Array.from(sheet.cssRules);
  } catch {
    return;
  }
  const own = sheet.href ?? base;
  for (const rule of rules) {
    if (isFaceRule(rule)) found.faces.push(faceOf(rule, own));
    else if (isImportRule(rule) && depth < 4) walkImport(rule, own, found, depth);
  }
}

function walkImport(rule: CSSImportRule, own: string, found: Found, depth: number): void {
  const address = wholeUrl(rule.href, own);
  let readable = false;
  try {
    readable = !!rule.styleSheet && !!rule.styleSheet.cssRules;
  } catch {
    readable = false;
  }
  if (readable && rule.styleSheet) walk(rule.styleSheet, own, found, depth + 1);
  else if (/^https?:/i.test(address) && !found.unread.includes(address)) found.unread.push(address);
}

/** A stylesheet from text, its addresses against `base`, or null where the browser can't make one. */
function sheetFromText(text: string, base: string): CSSStyleSheet | null {
  try {
    const sheet = new CSSStyleSheet({ baseURL: base });
    sheet.replaceSync(text);
    return sheet;
  } catch {
    return null;
  }
}

/** Every sheet the page and its open shadow roots have. */
function pageSheetsOf(doc: Document): CSSStyleSheet[] {
  const roots: (Document | ShadowRoot)[] = [doc, ...openRootsIn(doc.documentElement)];
  const out: CSSStyleSheet[] = [];
  for (const root of roots) {
    out.push(...Array.from(root.styleSheets ?? []), ...(root.adoptedStyleSheets ?? []));
  }
  return out.filter((sheet) => !isOwnSheet(sheet));
}

/** The faces on the page that are loaded: what is in use. */
function loadedFaces(doc: Document): Set<string> | null {
  const fonts = doc.fonts;
  if (!fonts || typeof fonts[Symbol.iterator] !== 'function') return null;
  const ids = new Set<string>();
  for (const face of fonts) {
    if (face.status !== 'loaded') continue;
    ids.add(faceId({ family: face.family, weight: face.weight, style: face.style, range: face.unicodeRange }));
  }
  return ids;
}

export interface FontOptions {
  /** Another site's stylesheets the page can't read, as text (`remoteSheets`), by `<link>`. */
  sheets?: ReadonlyMap<Element, string>;
  readFont?: ReadFont;
  readSheet?: ReadSheet;
  /** The room fonts may take, in characters of data. */
  budget?: number;
  wait?: number;
}

/** What the snapshot is written with: the rules to put in, and the sheets of the imports it fetched. */
export interface FontPlan {
  assets: Required<Pick<CssAssets, 'face' | 'imported'>>;
  /** Another site's stylesheet's text with its faces as the plan has them; the text as it was if it has none. */
  remote(text: string, address: string): string;
  /** The rules of the faces nothing on the page uses, with their addresses whole: a draft made of the page may use one. */
  unused: string;
}

/** The rules of every sheet the page has, with those of sheets written in as text and of imports it couldn't read. */
async function findFaces(doc: Document, o: FontOptions, signal: AbortSignal) {
  const found: Found = { faces: [], unread: [] };
  const imported = new Map<string, CSSStyleSheet>();
  for (const sheet of pageSheetsOf(doc)) walk(sheet, doc.baseURI, found);
  for (const [link, text] of o.sheets ?? []) {
    const address = (link as HTMLLinkElement).href;
    const sheet = /@font-face/i.test(text) ? sheetFromText(text, address) : null;
    if (sheet) walk(sheet, address, found);
  }
  const read = o.readSheet ?? pageSheets;
  const texts = await Promise.all(found.unread.slice(0, MOST_IMPORTS).map((a) => read(a, signal).catch(() => null)));
  found.unread.slice(0, MOST_IMPORTS).forEach((address, i) => {
    const sheet = texts[i] ? sheetFromText(texts[i] as string, address) : null;
    if (!sheet) return;
    imported.set(address, sheet);
    walk(sheet, address, found, 1);
  });
  return { faces: found.faces.slice(0, 4 * MOST_FACES), imported };
}

interface Carried {
  text: string;
  size: number;
  url: string;
}

/** The first of a face's files that can be had, within `TRIES`. */
async function firstFile(face: Face, read: ReadFont, signal: AbortSignal) {
  for (const source of sourceOrder(face.sources).slice(0, TRIES)) {
    const file = await read(source.url, signal).catch(() => null);
    if (file) return { file, url: source.url };
  }
  return null;
}

async function carry(winners: Face[], read: ReadFont, signal: AbortSignal): Promise<Map<string, Carried>> {
  const out = new Map<string, Carried>();
  await Promise.all(
    winners.slice(0, MOST_FACES).map(async (face) => {
      const got = await firstFile(face, read, signal);
      if (!got) return;
      const style = face.rule.style;
      const text = faceText((d) => style.getPropertyValue(d), got.file.data, got.file.format);
      out.set(face.key, { text, size: got.file.data.length, url: got.url });
    }),
  );
  return out;
}

/**
 * How the page's fonts are written into a snapshot, or null where there's nothing to go by (no `document.fonts`). The
 * files are fetched here, once for each address, within a few seconds.
 */
export async function planFonts(doc: Document, o: FontOptions = {}): Promise<FontPlan | null> {
  const loaded = loadedFaces(doc);
  if (!loaded) return null;
  const stop = new AbortController();
  const timer = setTimeout(() => stop.abort(), o.wait ?? FONT_WAIT);
  try {
    const { faces, imported } = await findFaces(doc, o, stop.signal);
    const { winners, leftOut } = chooseFaces(faces, loaded);
    const carried = await carry(
      winners.map((w) => faces.find((f) => f.key === w.key) as Face),
      o.readFont ?? pageFontFiles,
      stop.signal,
    );
    const taken: Taken[] = [...carried].map(([id, c]) => ({ id, url: c.url, size: c.size }));
    const kept = withinBudget(taken, o.budget ?? MAX_SNAPSHOT_FONTS);
    return { ...writtenWith(carried, kept, leftOut, imported), unused: unusedText(faces, loaded) };
  } finally {
    clearTimeout(timer);
  }
}

/** Families the page uses first: another weight of one is what a change most often wants. */
function unusedText(faces: readonly Face[], loaded: ReadonlySet<string>): string {
  const family = (face: Face) => face.rule.style.getPropertyValue('font-family');
  const inUse = new Set(faces.filter(({ id }) => loaded.has(id)).map(family));
  const unused = unusedFaces(faces, loaded);
  const texts = [...unused.filter((f) => inUse.has(family(f))), ...unused.filter((f) => !inUse.has(family(f)))].map(
    ({ rule, base }) => wholeUrlsInCss(rule.cssText, base),
  );
  let room = MAX_SNAPSHOT_FACES;
  return texts
    .filter((text) => {
      if (!isFaceRules(text) || text.length + 1 > room) return false;
      room -= text.length + 1;
      return true;
    })
    .join('\n');
}

function writtenWith(
  carried: ReadonlyMap<string, Carried>,
  kept: ReadonlySet<string>,
  leftOut: ReadonlySet<string>,
  imported: ReadonlyMap<string, CSSStyleSheet>,
): Omit<FontPlan, 'unused'> {
  const assets: FontPlan['assets'] = {
    face: (rule, base) => {
      const key = ruleKey(rule, base);
      if (kept.has(key)) return carried.get(key)?.text;
      return leftOut.has(key) ? null : undefined;
    },
    imported: (address) => imported.get(address),
  };
  return {
    assets,
    remote: (text, address) => {
      if (!/@font-face/i.test(text)) return text;
      const sheet = sheetFromText(text, address);
      return (sheet && sheetText(sheet, address, 0, assets)) ?? text;
    },
  };
}
