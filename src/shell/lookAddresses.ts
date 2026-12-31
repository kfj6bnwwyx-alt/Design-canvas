// The addresses in two looks of two pages, made to be compared (compareLooks.ts takes them as written): each whole, by
// its own page, and those of the canvas's own origins as paths, since a draft is served from another than the app. Pure.

import { LOOK_PROPS, type PlaceLook } from '../shared/placeLook.ts';

/** Where a look was read. */
export interface Place {
  /** The page's own address, a path. */
  page: string;
  /** The origins the canvas serves the app and drafts from: which of them says nothing. */
  own: readonly string[];
}

/** One of an address that is of the picture itself, or was cut short, so that nothing is known by it of another. */
const isCopy = (s: string) => s.includes('data:') || s.includes('blob:');
const CUT = /… \(\d+, \w+\)$/;
const isCut = (s: string) => CUT.test(s);
/** The outline of a drawing, or its points. */
const isOutline = (s: string) => /^[MmLlHhVvCcSsQqTtAaZz\d\s.,eE+-]+$/.test(s);
/** What a dev server puts on an address so that a browser loads it again. */
const STAMP = /([?&])t=\d+(&|$)/;

const unstamped = (path: string) => path.replace(STAMP, (_, before, after) => (after ? before : ''));

/** An address whole; what is none, or isn't all there, as it is. */
function wholeOne(address: string, { page, own }: Place): string {
  if (!address || address.startsWith('#') || isCopy(address) || isCut(address)) return address;
  const home = own[0] ?? 'http://canvas.invalid';
  try {
    const url = new URL(address, new URL(page, home));
    return own.includes(url.origin) || url.origin === home ? unstamped(url.pathname + url.search) + url.hash : url.href;
  } catch {
    return address;
  }
}

/** A picture's: one address, several for several screens, or an outline, which is none. */
function wholePicture(value: string, at: Place): string {
  if (isOutline(value) || isCut(value) || isCopy(value) || !/[\s,]/.test(value)) {
    return isOutline(value) ? value : wholeOne(value, at);
  }
  const each = value.split(/,\s*/).map((one) => one.trim().split(/\s+/));
  return each.map(([address, ...size]) => [wholeOne(address, at), ...size].join(' ')).join(', ');
}

/** Those in a style as a page computes it, which are whole there already. */
const wholeStyle = (value: string, at: Place): string =>
  value.replace(/url\("([^"]*)"\)/g, (_, address) => `url("${wholeOne(address, at)}")`);

/** Two that differ, where one or both can't be told from the other: a copy of a picture and its file, or a start alone. */
const isUntold = (a: string, b: string): boolean =>
  a !== b && (isCopy(a) !== isCopy(b) || (isCut(a) && isCut(b) && !isCopy(a) && !isOutline(a.replace(CUT, ''))));

const placed = (look: PlaceLook, at: Place): PlaceLook => ({
  ...look,
  styles: look.styles.map((values) => values.map((v) => (v.includes('url(') ? wholeStyle(v, at) : v))),
  pictures: look.pictures.map((v) => wholePicture(v, at)),
  links: look.links.map((v) => wholeOne(v, at)),
});

/** `b`'s addresses as `a`'s where they can't be told apart, and whether there were any. */
function levelled(a: readonly string[], b: readonly string[]): { list: string[]; untold: boolean } {
  let untold = false;
  const list = b.map((value, i) => {
    if (a[i] === undefined || !isUntold(a[i], value)) return value;
    untold = true;
    return a[i];
  });
  return { list, untold };
}

/** The same of the styles, each element's by the one in its place. */
function levelledStyles(a: PlaceLook, b: PlaceLook): { look: PlaceLook; untold: boolean } {
  let untold = false;
  const styles = b.elements.map(({ style }, i) => {
    const other = a.elements[i] && a.styles[a.elements[i].style];
    if (!other) return b.styles[style];
    return b.styles[style].map((value, n) => {
      const hasPicture = value.includes('url(') || other[n].includes('url(');
      if (!hasPicture || !LOOK_PROPS[n] || !isUntold(other[n], value)) return value;
      untold = true;
      return other[n];
    });
  });
  return { look: { ...b, styles, elements: b.elements.map((el, i) => ({ ...el, style: i })) }, untold };
}

/** Both with their addresses whole. `untold`: a picture of one can't be told from the other's, and is taken for the same. */
export function comparable(
  a: { look: PlaceLook; at: Place },
  b: { look: PlaceLook; at: Place },
): { a: PlaceLook; b: PlaceLook; untold: boolean } {
  const one = placed(a.look, a.at);
  const styled = levelledStyles(one, placed(b.look, b.at));
  const [pictures, links] = (['pictures', 'links'] as const).map((key) => levelled(one[key], styled.look[key]));
  return {
    a: one,
    b: { ...styled.look, pictures: pictures.list, links: links.list },
    untold: styled.untold || pictures.untold || links.untold,
  };
}
