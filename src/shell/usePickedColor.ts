// What the colour picker is picking: a colour as unclipped OKLCH and the format it will be written in. It is the
// picker's own while the person works, since a page reports each pick back late, and as another notation of it.

import { useLayoutEffect, useRef, useState } from 'react';
import { type ColorSlack, sameColor } from '../model/colors.ts';
import { type ColorFormat, formatOf, writeColor } from './colorFormat.ts';
import { type Oklch, toOklch } from './oklch.ts';

export const NOT_A_COLOR = 'Not a colour the canvas can read';

/** How far a page's report of a colour may be from what was sent and still be it: a channel rounded to a whole number. */
const ECHO: ColorSlack = { channel: 1, alpha: 0.01, oklab: 0.002 };

const BLACK: Oklch = { l: 0, c: 0, h: 0, a: 1 };

/** A colour's name as the browser knows it (`rebeccapurple`), as hex; null for no name. */
export function readColorName(name: string): string | null {
  if (!/^[a-z]+$/i.test(name) || name.toLowerCase() === 'currentcolor') return null;
  const ctx = document.createElement('canvas').getContext('2d');
  if (!ctx) return null;
  // A name the browser doesn't know leaves the fill as it was, so it is asked from two different ones.
  const read = (from: string) => {
    ctx.fillStyle = from;
    ctx.fillStyle = name;
    return String(ctx.fillStyle);
  };
  const first = read('#010203');
  return read('#040506') === first ? first : null;
}

/** A colour that says its alpha: after a slash, as a fourth value, in a hex of four or eight, or `transparent`. */
const statesAlpha = (css: string): boolean =>
  /\/|^#([\da-f]{4}|[\da-f]{8})$|^(rgb|hsl)a?\(([^,]*,){3}|^transparent$/i.test(css);

interface Picking {
  color: Oklch;
  format: ColorFormat;
}

/** Over nothing at all an invisible pick would show nothing, so it starts opaque. */
function readFrom(value: string, format: ColorFormat): Picking {
  const color = toOklch(value) ?? BLACK;
  return { color: color.a > 0 ? color : { ...color, a: 1 }, format };
}

interface Options {
  /** The format is the value's own to keep (a triplet's), with no alpha. */
  fixed?: boolean;
  readName?: (name: string) => string | null;
}

export function usePickedColor(
  value: string,
  format: ColorFormat,
  like: string | undefined,
  onValue: (css: string) => void,
  { fixed = false, readName = readColorName }: Options = {},
) {
  const [picking, setPicking] = useState(() => readFrom(value, format));
  // What has been sent and not yet come back, oldest first.
  const sent = useRef<string[]>([]);
  const seen = useRef(value);
  useLayoutEffect(() => {
    if (seen.current === value) return;
    seen.current = value;
    const at = sent.current.findIndex((css) => sameColor(css, value, ECHO) === true);
    if (at < 0) {
      sent.current = [];
      setPicking(readFrom(value, format));
    } else sent.current = sent.current.slice(at + 1);
  }, [value, format]);

  // A field forgets where its colour was written once a pick replaces that, so it is kept from the start.
  const [opened] = useState(like);

  /** The text a new value replaces, for how it was written: only where it is in the same format. */
  const likeFor = (as: ColorFormat): string | undefined =>
    [opened, like, value].find((text) => text !== undefined && formatOf(text) === as);

  const send = (next: Picking, as: string | undefined) => {
    setPicking(next);
    const css = writeColor(next.color, next.format, as);
    sent.current.push(css);
    onValue(css);
  };

  return {
    ...picking,
    /** The colour as it would be written now. */
    text: writeColor(picking.color, picking.format, likeFor(picking.format)),
    /** Shows the colour in another format, to be written at the next pick; gives it so written. */
    setFormat: (next: ColorFormat): string => {
      setPicking({ ...picking, format: next });
      return writeColor(picking.color, next, likeFor(next));
    },
    change: (part: Partial<Oklch>) =>
      send({ ...picking, color: { ...picking.color, ...part } }, likeFor(picking.format)),
    /** A colour typed in any notation; the reason it is refused, else null. */
    type: (typed: string): string | null => {
      const text = typed.trim();
      const css = toOklch(text) ? text : (readName(text) ?? '');
      const color = toOklch(css);
      if (!color) return NOT_A_COLOR;
      // One typed with no alpha keeps the one the field had, as a pick does.
      const a = statesAlpha(css) ? color.a : picking.color.a;
      if (fixed) send({ ...picking, color: { ...color, a: 1 } }, likeFor(picking.format));
      else send({ color: { ...color, a }, format: formatOf(text) }, text);
      return null;
    },
  };
}
