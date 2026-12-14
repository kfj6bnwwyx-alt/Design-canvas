// Checking that a token edit landed (SPEC.md, "Tokens"): with its preview off, every screen is asked what it computes
// the token to, and each answer is compared with the value that was asked for.

import type { LiveToken } from '../shared/tokens.ts';
import type { FrameModel } from './board.ts';
import { sameColor } from './colors.ts';
import type { SendState } from './editSending.ts';
import type { TrackedEdit } from './edits.ts';
import { tokenNameOf, tokenValueOf } from './tokenEdits.ts';

/** Half a pixel either way, and `rem` and `em` at the browser's usual 16 px: fractional layout and notation, not a real difference. */
const PX_SLACK = 0.5;
const REM_PX = 16;
const NUMBER_SLACK = 0.005;

interface Quantity {
  n: number;
  unit: string;
}

function quantity(part: string): Quantity | null {
  const m = /^(-?(?:\d+\.?\d*|\.\d+)(?:e[+-]?\d+)?)([a-z%]*)$/i.exec(part);
  return m ? { n: Number(m[1]), unit: m[2].toLowerCase() } : null;
}

const inPx = ({ n, unit }: Quantity): number | null =>
  unit === 'px' || (unit === '' && n === 0) ? n : unit === 'rem' || unit === 'em' ? n * REM_PX : null;

function samePart(a: string, b: string): boolean {
  if (a === b) return true;
  const x = quantity(a);
  const y = quantity(b);
  if (!x || !y) return false;
  if (x.unit === y.unit) return Math.abs(x.n - y.n) <= (x.unit === '' ? NUMBER_SLACK : 0.001);
  const [px, py] = [inPx(x), inPx(y)];
  return px !== null && py !== null && Math.abs(px - py) <= PX_SLACK;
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
  if (a === b || sameColor(a, b) === true) return true;
  const left = a.split(' ');
  const right = b.split(' ');
  return left.length === right.length && left.every((part, i) => samePart(part, right[i]));
}

/** What is wrong with one screen's report of a token: nothing (an empty list), or one sentence. */
export function tokenDifferences(name: string, want: string, got: readonly LiveToken[]): string[] {
  const seen = got.find((t) => t.name === name);
  if (!seen) return [`${name}: not declared on the page`];
  return sameTokenValue(want, seen.value) ? [] : [`${name}: wanted ${want}, got ${seen.value}`];
}

/**
 * The screens that read a token edit back: the connected ones whose page has been seen to declare the token, variants
 * too. A screen that never reported it (a draft with its own CSS, a page on another origin, a sheet it can't read) has
 * nothing to compare and is left out. Null while there is none, so the edit waits, as an element edit does when no
 * screen shows its page.
 */
export function tokenPlan(
  frames: readonly FrameModel[],
  connected: Record<string, boolean>,
  declares: (frame: FrameModel) => boolean,
): string[] | null {
  const ids = frames.filter((f) => connected[f.id] && declares(f)).map((f) => f.id);
  return ids.length ? ids : null;
}

/**
 * Whether an applied token edit is waiting with nothing to check it in: it is Claude's to have applied, and no connected
 * screen has a page seen to declare the token. An edit that is not a token's, or not applied, is never in this state,
 * and nor is one with a connected screen whose page hasn't reported its tokens yet (just opened, or loading again):
 * that page may yet declare it.
 */
export function noScreenCanCheck(
  t: TrackedEdit,
  state: SendState,
  frames: readonly FrameModel[],
  connected: Record<string, boolean>,
  declares: (frame: FrameModel, name: string) => boolean,
  reported: (frame: FrameModel) => boolean = () => true,
): boolean {
  const name = tokenNameOf(t);
  if (name === null || state !== 'applied') return false;
  if (frames.some((f) => connected[f.id] && !reported(f))) return false;
  return tokenPlan(frames, connected, (f) => declares(f, name)) === null;
}

/** What the waiting edit says in the list, so it doesn't seem stuck. */
export const NO_SCREEN_TO_CHECK =
  'No open screen shows a page that declares this token, so it can’t be checked. Open a screen of a page that uses it.';

/** The name and value a token edit asks for, or null for an edit that isn't one. */
export function tokenWant(t: TrackedEdit): { name: string; want: string } | null {
  const name = tokenNameOf(t);
  const want = tokenValueOf(t);
  return name !== null && want !== undefined ? { name, want } : null;
}
