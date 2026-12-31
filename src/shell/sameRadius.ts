// Whether two sets of corners come out as round. A browser scales radii that don't fit their box down until they do, so
// 9999px, half the height and Tailwind's `calc(infinity * 1px)` all draw one pill. Pure.

export interface BoxSize {
  width: number;
  height: number;
}

/** How far apart two radii may be, in px. */
const HAIR = 0.1;

/** `a`, `a b`, `a b c` or `a b c d` as the four of them. */
export function fourOf<T>([a, b = a, c = a, d = b]: readonly T[]): [T, T, T, T] {
  return [a, b, c, d];
}

/** One side's four radii in px, or null where one can't be read. */
function lengths(part: string, side: number): number[] | null {
  const each = part.trim().split(/\s+/);
  if (each.length > 4) return null;
  const px = each.map((one) => {
    const m = /^([\d.]+(?:e[-+]?\d+)?)(px|%)?$/i.exec(one);
    if (!m || (!m[2] && Number(m[1]) !== 0)) return Number.NaN;
    return m[2] === '%' ? (Number(m[1]) / 100) * side : Number(m[1]);
  });
  return px.some(Number.isNaN) ? null : fourOf(px);
}

/** The eight radii as they are drawn on a box, across and down for each corner. */
function drawnOn(value: string, { width, height }: BoxSize): number[] | null {
  const [flat, tall = flat, ...rest] = value.split('/');
  const [x, y] = [lengths(flat, width), lengths(tall, height)];
  if (!x || !y || rest.length) return null;
  // Top, right, bottom and left, each with the two corners it goes between.
  const sides = [
    [width, x[0] + x[1]],
    [height, y[1] + y[2]],
    [width, x[2] + x[3]],
    [height, y[3] + y[0]],
  ];
  const fit = Math.min(1, ...sides.filter(([, taken]) => taken > 0).map(([room, taken]) => room / taken));
  return [...x, ...y].map((r) => r * fit);
}

/** Whether both come out alike on each of the two boxes; null where one can't be read or a box has no size. */
export function sameRadius(a: string, b: string, boxes: readonly BoxSize[]): boolean | null {
  if (boxes.some(({ width, height }) => width <= 0 || height <= 0)) return null;
  const alike = boxes.map((box) => {
    const [x, y] = [drawnOn(a, box), drawnOn(b, box)];
    return x && y && x.every((r, i) => Math.abs(r - y[i]) <= HAIR);
  });
  return alike.includes(null) ? null : alike.every(Boolean);
}
