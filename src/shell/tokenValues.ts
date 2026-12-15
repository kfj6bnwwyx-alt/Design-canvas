// Whether two values of a token are the same (SPEC.md, "Tokens"). A plain module that imports nothing of the token
// edits, so recording an edit and checking one can both use it.

import { parseColor, sameColor } from './colors.ts';

/** Half a pixel either way, and `rem` and `em` at the browser's usual 16 px: fractional layout and notation, not a real difference. */
const PX_SLACK = 0.5;
const REM_PX = 16;
const NUMBER_SLACK = 0.005;

interface Quantity {
  n: number;
  unit: string;
}

/** How far apart two parts may be: to the eye (a page's rounding), or only in notation (a change that must be real). */
interface Slack {
  unitless: number;
  sameUnit: number;
  px: number;
  /** Whether `rem` and `em` are taken as the usual 16 px; an element's own values have no such root to ask. */
  relative: boolean;
}
const EYE: Slack = { unitless: NUMBER_SLACK, sameUnit: 0.001, px: PX_SLACK, relative: true };
const NOTATION: Slack = { unitless: 1e-9, sameUnit: 1e-9, px: 1e-9, relative: true };
const NOTATION_ABSOLUTE: Slack = { ...NOTATION, relative: false };

function quantity(part: string): Quantity | null {
  const m = /^(-?(?:\d+\.?\d*|\.\d+)(?:e[+-]?\d+)?)([a-z%]*)$/i.exec(part);
  return m ? { n: Number(m[1]), unit: m[2].toLowerCase() } : null;
}

const inPx = ({ n, unit }: Quantity, relative: boolean): number | null =>
  unit === 'px' || (unit === '' && n === 0) ? n : relative && (unit === 'rem' || unit === 'em') ? n * REM_PX : null;

function samePart(a: string, b: string, slack: Slack): boolean {
  if (a === b) return true;
  const x = quantity(a);
  const y = quantity(b);
  if (!x || !y) return false;
  if (x.unit === y.unit) return Math.abs(x.n - y.n) <= (x.unit === '' ? slack.unitless : slack.sameUnit);
  const [px, py] = [inPx(x, slack.relative), inPx(y, slack.relative)];
  return px !== null && py !== null && Math.abs(px - py) <= slack.px;
}

function sameParts(a: string, b: string, slack: Slack): boolean {
  const left = a.split(' ');
  const right = b.split(' ');
  return left.length === right.length && left.every((part, i) => samePart(part, right[i], slack));
}

/** The same colour written another way and no more: every channel rounds to the same 8 bits. */
function sameColorExactly(a: string, b: string): boolean {
  const x = parseColor(a);
  const y = parseColor(b);
  if (!x || !y || Math.abs(x.a - y.a) > 0.005) return false;
  return [x.r - y.r, x.g - y.g, x.b - y.b].every((d) => Math.abs(d) < 0.5);
}

const words = (value: string) => value.trim().toLowerCase().replace(/\s+/g, ' ');

/**
 * Whether two values of a token are the same to the eye: identical text, the same colour in another notation
 * (`#f00` and `rgb(255, 0, 0)`), or the same length or number in another notation (`1rem`, `16px`, `1.0`), each part of
 * a list of them on its own.
 */
export function sameTokenValue(want: string, got: string): boolean {
  const a = words(want);
  const b = words(got);
  return a === b || sameColor(a, b) === true || sameParts(a, b, EYE);
}

/**
 * Whether two values of a token are one value written two ways: the same text, the same colour in another notation, or
 * the same length in another unit (`#ff0000` and `rgb(255, 0, 0)`, `1rem` and `16px`), with none of the slack
 * `sameTokenValue` allows a page's rounding. For telling an edit that changes nothing from a small real one.
 */
export function sameTokenValueExactly(a: string, b: string): boolean {
  const x = words(a);
  const y = words(b);
  return x === y || sameColorExactly(x, y) || sameParts(x, y, NOTATION);
}

/**
 * Whether two CSS values of an element are one value written two ways, and nothing the page could tell apart: the same
 * colour (`#fff`, `rgb(255, 255, 255)`), or the same number or `px` length (`16px`, `16.0px`, `0`). `rem`, `em` and
 * percentages are never resolved: the shell does not know the root's size or the parent's, so `1rem` and `16px` differ
 * here (the same unit still compares by number, `1.0rem` and `1rem`).
 */
export function sameCssValue(a: string, b: string): boolean {
  const x = words(a);
  const y = words(b);
  return x === y || sameColorExactly(x, y) || sameParts(x, y, NOTATION_ABSOLUTE);
}
