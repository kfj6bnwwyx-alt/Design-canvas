// Whether two values of a style draw the same though they may be written in two ways, as an option and the component
// built from it often are: a hex and an oklch() colour, 0 and 0px, 9999px and a pill's own radius. Pure.

import { isShortened } from '../shared/placeLook.ts';
import { sameDrawnColor } from './sameDrawnColor.ts';
import { type BoxSize, fourOf, sameRadius } from './sameRadius.ts';

/** What an element has that says how a value of it is drawn. */
export interface Drawn extends BoxSize {
  /** Its `color`, which `currentcolor` stands for. */
  color: string;
}

/** How far apart two lengths may be, in px, and two bare numbers, which a browser may round. */
const HAIR = 0.1;
const SPECK = 0.0001;
/** Past this a length only says that there is no end to it. */
const ENDLESS = 9999;

const TOKEN =
  /url\((?:"[^"]*"|'[^']*'|[^)]*)\)|"(?:\\.|[^"\\])*"|'(?:\\.|[^'\\])*'|(?:rgba?|hsla?|hwb|lab|lch|oklab|oklch|color)\([^()]*\)|#[\da-f]{3,8}\b|[-+]?(?:\d+\.?\d*|\.\d+)(?:e[-+]?\d+)?(?:%|[a-z]+)?|[-\w]+|[^\s\w]/gi;
const COLOR = /^(?:#|(?:rgba?|hsla?|hwb|lab|lch|oklab|oklch|color)\(|transparent$)/i;
const NUMBER = /^([-+]?(?:\d+\.?\d*|\.\d+)(?:e[-+]?\d+)?)(%|[a-z]+)?$/i;

const tokensOf = (value: string): string[] => value.match(TOKEN) ?? [];

function sameNumber(a: string, b: string): boolean {
  const [x, y] = [NUMBER.exec(a), NUMBER.exec(b)];
  if (!x || !y) return false;
  const [m, n] = [Number(x[1]), Number(y[1])];
  if (m === 0 && n === 0) return true;
  if ((x[2] ?? '').toLowerCase() !== (y[2] ?? '').toLowerCase()) return false;
  if (x[2] === 'px') return Math.abs(m - n) <= HAIR || (m >= ENDLESS && n >= ENDLESS);
  return Math.abs(m - n) <= SPECK;
}

/** Whether two draw the same: `stronger`, but for a colour that a wide-gamut screen shows stronger in one of them. */
export type Alike = boolean | 'stronger';

const sameToken = (a: string, b: string): Alike =>
  a === b || (COLOR.test(a) && COLOR.test(b) ? sameDrawnColor(a, b) : sameNumber(a, b));

function sameTokens(a: readonly string[], b: readonly string[]): Alike {
  if (a.length !== b.length) return false;
  const each = a.map((one, i) => sameToken(one, b[i]));
  return !each.includes(false) && (each.includes('stronger') ? 'stronger' : true);
}

/** A family of these names is a kind of font only without quotes. */
const KINDS =
  /^(serif|sans-serif|monospace|cursive|fantasy|system-ui|math|emoji|fangsong|ui-(serif|sans-serif|monospace|rounded)|-apple-system|blinkmacsystemfont)$/i;

/** The families of a font, each as it is without its quotes. */
const families = (value: string): string =>
  (value.match(/"[^"]*"|'[^']*'|[^,]+/g) ?? [])
    .map((one) => one.trim())
    .filter(Boolean)
    .map((one) => {
      const bare = one.replace(/^(["'])(.*)\1$/, '$2').toLowerCase();
      return bare !== one.toLowerCase() && KINDS.test(bare) ? `"${bare}"` : bare.replace(/\s+/g, ' ');
    })
    .join(',');

/** What moves, turns or sizes nothing. */
const STILL = /^(matrix\(1, 0, 0, 1, 0, 0\)|matrix3d\(1, 0, 0, 0, 0, 1, 0, 0, 0, 0, 1, 0, 0, 0, 0, 1\))$/;
const TO_SIDE: Record<string, string> = { top: '0deg', right: '90deg', bottom: '180deg', left: '270deg' };

/** A gradient with what goes without saying left out: that it goes down, and from its start to its end. */
const gradients = (value: string): string =>
  value
    .replace(/(linear-gradient\()to (top|right|bottom|left)(?=[,\s])/g, (_, open, side) => open + TO_SIDE[side])
    .replace(/(linear-gradient\()180deg,\s*/g, '$1');

/** Of the stops of a gradient, those that are where they would be anyway. */
function stops(tokens: readonly string[]): string[] {
  const opens = (i: number) => /-gradient$/.test(tokens[i] ?? '') && tokens[i + 1] === '(';
  let depth = 0;
  let first = false;
  return tokens.filter((token, i) => {
    if (token === '(') {
      depth++;
      first = opens(i - 1);
    }
    if (token === ')') depth--;
    const isAtColor = depth > 0 && COLOR.test(tokens[i - 1] ?? '');
    const isStart = first && isAtColor && NUMBER.exec(token)?.[1] === '0' && tokens[i + 1] === ',';
    const isEnd = isAtColor && token === '100%' && tokens[i + 1] === ')';
    if (isAtColor) first = false;
    return !isStart && !isEnd;
  });
}

const twice = (value: string): string =>
  value
    .split(',')
    .map((layer) => layer.trim().replace(/^(\S+) \1$/, '$1'))
    .join(', ');

const four = (value: string): string => {
  const tokens = tokensOf(value);
  return tokens.length <= 4 ? fourOf(tokens).join(' ') : value;
};

const nothing = (value: string): string => (value === 'normal' ? '0px' : value);

/** What a value of each comes to, for those with several ways to say one thing. */
const PLAIN: Record<string, (value: string) => string> = {
  'font-family': families,
  'font-weight': (v) => ({ normal: '400', bold: '700' })[v] ?? v,
  'letter-spacing': nothing,
  'word-spacing': nothing,
  gap: (v) => twice(v.replaceAll('normal', '0px')),
  transform: (v) => (STILL.test(v) ? 'none' : v),
  rotate: (v) => (v === 'none' ? '0deg' : v),
  scale: (v) => (v === 'none' ? '1' : twice(v)),
  'background-image': gradients,
  'mask-image': gradients,
  'background-size': twice,
  'mask-size': twice,
  'background-repeat': twice,
  'mask-repeat': twice,
  'border-color': four,
  'border-width': four,
  'border-style': four,
};

/** Whole tokens of the start of one that was cut short: its last may be half of a colour, or of a word. */
const startTokens = (value: string): string[] =>
  tokensOf(
    value.replace(/… \(\d+, \w+\)$/, '').replace(/(rgba?|hsla?|hwb|lab|lch|oklab|oklch|color)\([^()]*$/i, ''),
  ).slice(0, -1);

/** Two that were cut short: null where they are the same as far as they go, and written in two ways. */
function sameStart(a: string, b: string): boolean | null {
  const [x, y] = [startTokens(a), startTokens(b)];
  const n = Math.min(x.length, y.length);
  const isOneWay = x.slice(0, n).every((one, i) => one === y[i]);
  return !isOneWay && sameTokens(x.slice(0, n), y.slice(0, n)) ? null : false;
}

/** Whether a value of `a` draws what one of `b` does; null where too little was read of them to tell. */
export function sameValue(prop: string, was: string, is: string, a: Drawn, b: Drawn): Alike | null {
  if (was === is) return true;
  if (prop === 'border-radius') {
    const alike = sameRadius(was, is, [a, b]);
    if (alike !== null) return alike;
  }
  const said = (value: string, { color }: Drawn) => (value.toLowerCase() === 'currentcolor' ? color : value);
  const plain = PLAIN[prop] ?? ((value: string) => value);
  const [x, y] = [plain(said(was, a)), plain(said(is, b))];
  if (x === y) return true;
  if (isShortened(x) || isShortened(y)) return sameStart(x, y);
  return sameTokens(stops(tokensOf(x)), stops(tokensOf(y)));
}
