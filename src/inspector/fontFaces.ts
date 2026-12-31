// Which `@font-face` rules a last-seen snapshot carries and how they are written (SPEC.md, "Last-seen snapshots"): only
// the faces the page is using (`document.fonts` entries that are loaded, matched by family, weight, style and
// unicode-range), each with the one file it takes from `src`, woff2 first, as data. Plain functions over plain values;
// pageFonts.ts reads the page and fetches the files.

import { cssUrls } from './cssUrls.ts';

/** What tells one face from another, as a rule or a loaded `FontFace` gives it. */
export interface FaceDescriptor {
  family: string;
  weight: string;
  style: string;
  range: string;
}

const WEIGHTS: Record<string, string> = { normal: '400', bold: '700' };

const normalFamily = (family: string) =>
  family
    .trim()
    .replace(/^["']|["']$/g, '')
    .toLowerCase();

const normalWeight = (weight: string) => {
  const w = weight.trim().toLowerCase();
  if (!w) return '400';
  return w
    .split(/\s+/)
    .map((part) => WEIGHTS[part] ?? part)
    .join(' ')
    .replace(/^(\d+) \1$/, '$1');
};

const normalStyle = (style: string) => style.trim().toLowerCase() || 'normal';

/** A face with no range covers everything. */
const normalRange = (range: string) => {
  const r = range.replace(/\s+/g, '').toLowerCase();
  return r === '' || r === 'u+0-10ffff' ? 'u+0-10ffff' : r;
};

/** A descriptor with each part in one form, so a rule's and a loaded face's compare. */
export const normalFace = (d: FaceDescriptor): FaceDescriptor => ({
  family: normalFamily(d.family),
  weight: normalWeight(d.weight),
  style: normalStyle(d.style),
  range: normalRange(d.range),
});

export const faceId = (d: FaceDescriptor): string => {
  const n = normalFace(d);
  return [n.family, n.weight, n.style, n.range].join('|');
};

/** One file a rule's `src` offers. */
export interface FaceSource {
  url: string;
  format: string;
}

/** How a character changes where a scan of a value is: inside brackets, and inside a string. */
function scanned(c: string, depth: number, quote: string): { depth: number; quote: string } {
  if (quote) return { depth, quote: c === quote ? '' : quote };
  if (c === '"' || c === "'") return { depth, quote: c };
  return { depth: depth + (c === '(' ? 1 : c === ')' ? -1 : 0), quote };
}

/** Splits at the commas outside brackets and strings. */
function topLevel(list: string): string[] {
  const parts: string[] = [];
  let state = { depth: 0, quote: '' };
  let from = 0;
  for (let i = 0; i < list.length; i++) {
    if (state.quote && list[i] === '\\') i++;
    else if (!state.quote && list[i] === ',' && state.depth === 0) {
      parts.push(list.slice(from, i));
      from = i + 1;
    } else state = scanned(list[i], state.depth, state.quote);
  }
  parts.push(list.slice(from));
  return parts;
}

const formatOf = (entry: string, url: string): string => {
  const hint = /format\(\s*["']?([^"')\s]+)/i.exec(entry)?.[1]?.toLowerCase();
  if (hint) return hint;
  const ext = /\.(woff2|woff|ttf|otf)(?:[?#]|$)/i.exec(url)?.[1]?.toLowerCase();
  return ext === 'ttf' ? 'truetype' : ext === 'otf' ? 'opentype' : (ext ?? '');
};

/** The files a `src` value names, made whole against `base`, in the order given; `local()` ones are left out. */
export function faceSources(src: string, base: string): FaceSource[] {
  const out: FaceSource[] = [];
  for (const entry of topLevel(src)) {
    const found = cssUrls(entry)[0];
    if (!found) continue;
    try {
      const url = new URL(found.url, base).href;
      if (/^https?:/i.test(url)) out.push({ url, format: formatOf(entry, url) });
    } catch {
      // Not an address.
    }
  }
  return out;
}

const PREFERRED = ['woff2', 'woff', 'truetype', 'opentype'];

/** The sources in the order to try them: woff2 first, then the smaller formats, then whatever else is offered. */
export function sourceOrder(sources: readonly FaceSource[]): FaceSource[] {
  const rank = (s: FaceSource) => {
    const i = PREFERRED.indexOf(s.format);
    return i < 0 ? PREFERRED.length : i;
  };
  return sources
    .map((s, i) => ({ s, i }))
    .sort((a, b) => rank(a.s) - rank(b.s) || a.i - b.i)
    .map((x) => x.s);
}

/** The kind of font file some bytes are, by their first bytes, or null: an error page isn't one. */
export function sniffFont(bytes: Uint8Array): { mime: string; format: string } | null {
  const tag = String.fromCharCode(...bytes.subarray(0, 4));
  if (tag === 'wOF2') return { mime: 'font/woff2', format: 'woff2' };
  if (tag === 'wOFF') return { mime: 'font/woff', format: 'woff' };
  if (tag === 'OTTO') return { mime: 'font/otf', format: 'opentype' };
  if (tag === 'true' || (bytes[0] === 0 && bytes[1] === 1 && bytes[2] === 0 && bytes[3] === 0))
    return { mime: 'font/ttf', format: 'truetype' };
  return null;
}

/** A face to take: which, and the file it comes as. */
export interface Taken {
  id: string;
  url: string;
  /** The size of the copy, in characters of data. */
  size: number;
}

/**
 * Which of the faces fit in `budget`, smallest first. A file two faces share (a variable font) is counted once. Those
 * left out are used faces that stay as they were.
 */
export function withinBudget(taken: readonly Taken[], budget: number): Set<string> {
  const kept = new Set<string>();
  const files = new Set<string>();
  let left = budget;
  for (const t of [...taken].sort((a, b) => a.size - b.size)) {
    const cost = files.has(t.url) ? 0 : t.size;
    if (cost > left) continue;
    left -= cost;
    files.add(t.url);
    kept.add(t.id);
  }
  return kept;
}

/** The descriptors a rule is written with, besides `src`. */
export const FACE_DESCRIPTORS = [
  'font-family',
  'font-style',
  'font-weight',
  'font-stretch',
  'font-display',
  'unicode-range',
  'font-variation-settings',
  'font-feature-settings',
  'size-adjust',
  'ascent-override',
  'descent-override',
  'line-gap-override',
] as const;

/** A rule with its file as data. */
export function faceText(read: (descriptor: string) => string, data: string, format: string): string {
  const parts = FACE_DESCRIPTORS.map((d) => [d, read(d).trim()] as const)
    .filter(([, value]) => value)
    .map(([d, value]) => `${d}:${value}`);
  const hint = format ? ` format("${format}")` : '';
  return `@font-face{${parts.join(';')};src:url("${data}")${hint}}`;
}

/** A rule as far as choosing goes: what it is (`id`) and which rule it is, by what it points at (`key`). */
export interface FaceInfo {
  key: string;
  id: string;
}

/**
 * The rules of faces in use that win (the last of those that match one loaded face, as in CSS), and the keys of those
 * to leave out: faces not in use, and rules a later one for the same face overrides.
 */
export function chooseFaces(
  faces: readonly FaceInfo[],
  loadedIds: ReadonlySet<string>,
): { winners: FaceInfo[]; leftOut: Set<string> } {
  const last = new Map<string, FaceInfo>();
  for (const face of faces) if (loadedIds.has(face.id)) last.set(face.id, face);
  const winners = [...last.values()];
  const winning = new Set(winners.map((w) => w.key));
  const leftOut = new Set(faces.filter((f) => !winning.has(f.key)).map((f) => f.key));
  return { winners, leftOut };
}

/** The faces nothing on the page has loaded, each by the last rule for it: what is made of the page may use one. */
export function unusedFaces<T extends FaceInfo>(faces: readonly T[], loadedIds: ReadonlySet<string>): T[] {
  const last = new Map<string, T>();
  for (const face of faces) if (!loadedIds.has(face.id)) last.set(face.id, face);
  return [...last.values()];
}
