// What is different between two looks (src/shared/placeLook.ts). They may be of one place before and after, or of two
// pieces of two pages: nothing here goes by where they were read. What can't be compared is said to be so, and is never
// taken for the same. Pure.

import { LOOK_PROPS, type PlaceLook, startOf, type Unread } from '../shared/placeLook.ts';
import { clip, plural } from '../shared/text.ts';
import { type Drawn, sameValue } from './sameValue.ts';

export interface Compared {
  /** Each thing seen to differ, in a few words. */
  what: string[];
  /** Why no more is known: one couldn't be read whole, or they are `built` of other elements. Null when all was compared. */
  unsure: Unread | 'built' | null;
  /** What it says is all that is different, but for the room the words take: it may be the page's own data. */
  onlyWords: boolean;
  /** A colour of one is what an sRGB screen paints of the other's, which a wide-gamut one shows stronger; absent where none is. */
  stronger?: true;
}

/** What is said of colours that are so, `where` being the two. */
export const strongerNote = (where: string): string =>
  `Some colours are stronger on a wide-gamut screen ${where}: the other has them as hex or rgb().`;

/** A page may be laid out a fraction off, and the person is told of a pixel no more than this. */
const PIXEL = 1;
const MOST_WORDS = 40;
/** How many differences of one are told. */
const MOST_TOLD = 8;

export const isFar = (a: number, b: number) => Math.abs(a - b) > PIXEL;
const px = (n: number) => `${Math.round(n * 10) / 10}px`;

/** Its width and height are its box's, compared there. */
const PROPS = LOOK_PROPS.map((prop, i) => ({ prop, i })).filter(({ prop }) => prop !== 'width' && prop !== 'height');
const COLOR = LOOK_PROPS.indexOf('color');

/** One style that differs, by its values where they part before the end of what was kept of them. */
function styleApart(prop: string, was: string, is: string, than: string): string {
  const [before, after] = [startOf(was), startOf(is)];
  return before === after ? `${prop} is another further on` : `${prop} ${after}, ${than} ${before}`;
}

interface StylesApart {
  /** What is different of one element's styles. */
  of: (i: number) => string[];
  /** Whether any could not be told, being cut short. */
  isUnsure: () => boolean;
  /** Whether any colour is alike but on a wide-gamut screen. */
  isStronger: () => boolean;
}

/** Each two sets of values are compared once however many have them, on a box of each size. */
function stylesApart(before: PlaceLook, after: PlaceLook, than: string): StylesApart {
  const known = new Map<string, string[]>();
  let unsure = false;
  let stronger = false;
  const drawn = ({ elements, styles }: PlaceLook, i: number): Drawn => ({
    width: elements[i].box[2],
    height: elements[i].box[3],
    color: styles[elements[i].style][COLOR],
  });
  const compare = (i: number): string[] => {
    const [was, is] = [before, after].map((look) => look.styles[look.elements[i].style]);
    const [from, to] = [drawn(before, i), drawn(after, i)];
    return PROPS.flatMap(({ prop, i: at }) => {
      const same = sameValue(prop, was[at], is[at], from, to);
      unsure ||= same === null;
      stronger ||= same === 'stronger';
      return same === false ? [styleApart(prop, was[at], is[at], than)] : [];
    });
  };
  const of = (i: number) => {
    const key = [before, after].flatMap(({ elements }) => [elements[i].style, ...elements[i].box.slice(2)]).join();
    const what = known.get(key) ?? compare(i);
    known.set(key, what);
    return what;
  };
  return { of, isUnsure: () => unsure, isStronger: () => stronger };
}

/** The words where they part, since two long texts may start alike. */
function wordsApart(before: PlaceLook, after: PlaceLook, than: string): string {
  const [was, is] = [startOf(before.words), startOf(after.words)];
  if (was === is) return 'words further on';
  let at = 0;
  while (at < is.length && is[at] === was[at]) at++;
  const from = at < MOST_WORDS - 10 ? 0 : at - 10;
  const quoted = (words: string) => `“${from ? '…' : ''}${clip(words.slice(from), MOST_WORDS)}”`;
  return `words ${quoted(is)}, ${than} ${quoted(was)}`;
}

const SIDES = ['width', 'height'] as const;

function sizeApart(before: PlaceLook, after: PlaceLook, i: number, than: string): string[] {
  const [was, is] = [before.elements[i].box, after.elements[i].box];
  return SIDES.filter((_, n) => isFar(was[n + 2], is[n + 2])).map((side) => {
    const n = SIDES.indexOf(side) + 2;
    return `${side} ${px(is[n])}, ${than} ${px(was[n])}`;
  });
}

const isMoved = (before: PlaceLook, after: PlaceLook, i: number): boolean =>
  [0, 1].some((n) => isFar(before.elements[i].box[n], after.elements[i].box[n]));

/** Whether both are built alike, tags aside: only then is it known which element of one is which of the other. */
const isBuiltAlike = (a: PlaceLook, b: PlaceLook): boolean =>
  a.elements.length === b.elements.length && a.elements.every((el, i) => el.depth === b.elements[i].depth);

function insideApart(before: PlaceLook, after: PlaceLook, styles: (i: number) => string[], than: string) {
  const boxes: string[] = [];
  const looks: string[] = [];
  after.elements.forEach(({ tag }, i) => {
    if (i === 0) return;
    const size = sizeApart(before, after, i, than);
    boxes.push(...size.map((what) => `${tag} in it: ${what}`));
    if (!size.length && isMoved(before, after, i)) boxes.push(`${tag} in it: in another place`);
    looks.push(...styles(i).map((what) => `${tag} in it: ${what}`));
  });
  return { boxes, looks };
}

function told(all: string[]): string[] {
  const each = [...new Set(all)];
  return each.length <= MOST_TOLD
    ? each
    : [...each.slice(0, MOST_TOLD), `and ${plural(each.length - MOST_TOLD, 'more difference')}`];
}

/** `than` is what the first is called where a value of it is told. */
export function compareLooks(before: PlaceLook, after: PlaceLook, than = 'was'): Compared {
  const isAlike = isBuiltAlike(before, after);
  const styles = stylesApart(before, after, than);
  const words = before.words === after.words ? [] : [wordsApart(before, after, than)];
  const drawn = ({ pictures, sets = [] }: PlaceLook) => [...pictures, '', ...sets].join('\n');
  const media = [
    ...(drawn(before) === drawn(after) ? [] : ['a picture in it']),
    ...(before.links.join('\n') === after.links.join('\n') ? [] : ['a link in it']),
  ];
  const inside = isAlike ? insideApart(before, after, styles.of, than) : { boxes: [], looks: [] };
  const looks = [...styles.of(0), ...media, ...inside.looks];
  return {
    what: told([
      ...sizeApart(before, after, 0, than),
      ...styles.of(0),
      ...words,
      ...media,
      ...inside.looks,
      ...inside.boxes,
    ]),
    unsure: before.unread ?? after.unread ?? (styles.isUnsure() ? 'long' : isAlike ? null : 'built'),
    onlyWords: words.length > 0 && !looks.length && isAlike,
    ...(styles.isStronger() && { stronger: true }),
  };
}
