// The addresses in two looks of two pages, made to be compared (compareLooks.ts takes them as written): each whole, by
// its own page, and those of the canvas's own origins as paths, since a draft is served from another than the app. Pure.

import { isShortened, type PlaceLook } from '../shared/placeLook.ts';
import { parseSrcset, writeSrcset } from '../shared/srcset.ts';

/** Where a look was read. */
export interface Place {
  /** The page's own address, a path. */
  page: string;
  /** The origins the canvas serves the app and drafts from: which of them says nothing. */
  own: readonly string[];
}

/** One of an address that is of the picture itself, or was cut short, so that nothing is known by it of another. */
const isCopy = (s: string) => s.includes('data:') || s.includes('blob:');
/** The outline of a drawing, or its points. */
const isOutline = (s: string) => /^[MmLlHhVvCcSsQqTtAaZz\d\s.,eE+-]+$/.test(s);
/** What a dev server puts on an address so that a browser loads it again. */
const STAMP = /([?&])t=\d+(&|$)/;

const unstamped = (path: string) => path.replace(STAMP, (_, before, after) => (after ? before : ''));

/** An address whole, by the page it is on; what is none, or isn't all there, as it is. */
function wholeOne(address: string, { page, own }: Place): string {
  if (!address || isCopy(address) || isShortened(address)) return address;
  const home = own[0] ?? 'http://canvas.invalid';
  try {
    const url = new URL(address, new URL(page, home));
    return own.includes(url.origin) || url.origin === home ? unstamped(url.pathname + url.search) + url.hash : url.href;
  } catch {
    return address;
  }
}

/** What a drawing has instead of an address is left as it is. */
const wholePicture = (value: string, at: Place): string => (isOutline(value) ? value : wholeOne(value, at));

/** Several addresses for several screens, read as a browser does: only of what was written as such a set. */
const wholeSet = (value: string, at: Place): string =>
  isShortened(value) || isCopy(value)
    ? value
    : writeSrcset(parseSrcset(value).map((one) => ({ ...one, url: wholeOne(one.url, at) })));

/** Those in a style as a page computes it, which are whole there already. */
const wholeStyle = (value: string, at: Place): string =>
  value.replace(/url\("([^"]*)"\)/g, (_, address) => `url("${wholeOne(address, at)}")`);

/**
 * Two that differ, where one can't be told from the other: a copy of a picture, which may be of the other or a smaller
 * one of the same, or the starts of two long addresses.
 */
function whyUntold(a: string, b: string): 'copy' | 'long' | null {
  if (a === b) return null;
  if (isCopy(a) || isCopy(b)) return 'copy';
  return isShortened(a) && isShortened(b) && !isOutline(a.replace(/… \(\d+, \w+\)$/, '')) ? 'long' : null;
}

/** What can't be told of two looks: whether a picture is the same one, for either reason, or a link goes to the same place. */
type Untold = 'picture' | 'longPicture' | 'link';

/** One of `b` as it is to be compared with `a`'s in its place, and why it is only taken for the same, if it is. */
type Levelled = { value: string; untold: 'copy' | 'long' | null };

/** Written the same on both, they are the same, whatever they come to on each page. */
function level(
  a: string | undefined,
  b: string,
  whole: (value: string, at: Place) => string,
  at: [Place, Place],
): Levelled {
  if (a === undefined) return { value: whole(b, at[1]), untold: null };
  const [one, other] = [whole(a, at[0]), whole(b, at[1])];
  if (a === b) return { value: one, untold: null };
  const untold = whyUntold(one, other);
  return { value: untold ? one : other, untold };
}

/** `b`'s addresses as `a`'s where they are the same or can't be told apart. */
const levelled = (
  a: readonly string[],
  b: readonly string[],
  whole: (value: string, at: Place) => string,
  at: [Place, Place],
): Levelled[] => b.map((value, i) => level(a[i], value, whole, at));

/** The same of the styles, each element's by the one in its place. */
function levelledStyles(a: PlaceLook, b: PlaceLook, at: [Place, Place]): Levelled[][] {
  const whole = (value: string, place: Place) => (value.includes('url(') ? wholeStyle(value, place) : value);
  return b.elements.map(({ style }, i) => {
    const other = a.elements[i] && a.styles[a.elements[i].style];
    return b.styles[style].map((value, n) => {
      const hasPicture = value.includes('url(') || other?.[n].includes('url(');
      return hasPicture ? level(other?.[n], value, whole, at) : { value, untold: null };
    });
  });
}

const values = (all: Levelled[]): string[] => all.map(({ value }) => value);

/** Both with their addresses whole. `untold`: something of one can't be told from the other's, and is taken for the same. */
export function comparable(
  { look: a, at: from }: { look: PlaceLook; at: Place },
  { look: b, at: to }: { look: PlaceLook; at: Place },
): { a: PlaceLook; b: PlaceLook; untold: Untold | null } {
  const at: [Place, Place] = [from, to];
  const styles = levelledStyles(a, b, at);
  const pictures = levelled(a.pictures, b.pictures, wholePicture, at);
  const sets = levelled(a.sets ?? [], b.sets ?? [], wholeSet, at);
  const links = levelled(a.links, b.links, wholeOne, at);
  const drawn = [...styles, pictures, sets].flat();
  const untoldOf = (): Untold | null => {
    if (drawn.some(({ untold }) => untold === 'copy')) return 'picture';
    if (drawn.some(({ untold }) => untold)) return 'longPicture';
    return links.some(({ untold }) => untold) ? 'link' : null;
  };
  return {
    a: {
      ...a,
      styles: a.styles.map((set) => set.map((v) => (v.includes('url(') ? wholeStyle(v, from) : v))),
      pictures: a.pictures.map((v) => wholePicture(v, from)),
      sets: a.sets?.map((v) => wholeSet(v, from)),
      links: a.links.map((v) => wholeOne(v, from)),
    },
    b: {
      ...b,
      elements: b.elements.map((el, i) => ({ ...el, style: i })),
      styles: styles.map(values),
      pictures: values(pictures),
      sets: values(sets),
      links: values(links),
    },
    untold: untoldOf(),
  };
}
