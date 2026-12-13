// What a file of the app may be copied beside a published draft as, by the type the app said it is. The copy is named
// for that type, never for the address it came from, so a host serves it as what was checked.

/** What a draft's link needs: a stylesheet, a picture, or either a picture or a font (from inside a stylesheet). */
export type Want = 'css' | 'image' | 'asset';

export type Kind = 'css' | 'image' | 'font' | 'svg';

export interface Classified {
  kind: Kind;
  /** The file's extension in the copy. */
  ext: string;
}

const TYPES: Record<string, Classified> = {
  'text/css': { kind: 'css', ext: 'css' },
  'image/png': { kind: 'image', ext: 'png' },
  'image/jpeg': { kind: 'image', ext: 'jpg' },
  'image/gif': { kind: 'image', ext: 'gif' },
  'image/webp': { kind: 'image', ext: 'webp' },
  'image/avif': { kind: 'image', ext: 'avif' },
  'image/x-icon': { kind: 'image', ext: 'ico' },
  'image/vnd.microsoft.icon': { kind: 'image', ext: 'ico' },
  'image/svg+xml': { kind: 'svg', ext: 'svg' },
  'font/woff2': { kind: 'font', ext: 'woff2' },
  'font/woff': { kind: 'font', ext: 'woff' },
  'font/ttf': { kind: 'font', ext: 'ttf' },
  'font/otf': { kind: 'font', ext: 'otf' },
  'application/font-woff2': { kind: 'font', ext: 'woff2' },
  'application/font-woff': { kind: 'font', ext: 'woff' },
  'application/x-font-woff': { kind: 'font', ext: 'woff' },
  'application/x-font-ttf': { kind: 'font', ext: 'ttf' },
  'application/x-font-truetype': { kind: 'font', ext: 'ttf' },
  'application/x-font-otf': { kind: 'font', ext: 'otf' },
  'application/x-font-opentype': { kind: 'font', ext: 'otf' },
};

const ALLOWED: Record<Want, Kind[]> = {
  css: ['css'],
  image: ['image'],
  asset: ['image', 'font', 'svg'],
};

/** What a `Content-Type` header says, as the essence of the type: no parameters, in lower case. */
export const essence = (header: string | null | undefined): string => (header ?? '').split(';')[0].trim().toLowerCase();

/** What the file is, when it is something that is wanted here; otherwise why it can't be copied. */
export function classify(header: string | null | undefined, want: Want): Classified | { why: string } {
  const type = essence(header);
  const found = TYPES[type];
  if (!found) return { why: type ? `its type, ${type}, isn’t one that is copied` : 'it says no type' };
  if (!ALLOWED[want].includes(found.kind)) {
    return {
      why:
        found.kind === 'svg'
          ? 'an SVG isn’t copied where a page can open it by its address'
          : `it is ${type}, not what the page asks for`,
    };
  }
  return found;
}
