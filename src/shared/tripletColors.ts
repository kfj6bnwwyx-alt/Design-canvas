// A colour token written as a bare triplet (shadcn's `--primary: 222 47% 11%`), which a page turns into a colour with
// `hsl(var(--primary))`. What is told from the page is here; showing and writing one is `src/shell/tripletColors.ts`.

/** The colour functions a triplet is read and written for. */
export type TripletFn = 'hsl' | 'rgb' | 'oklch' | 'oklab';

export const TRIPLET_FNS: readonly TripletFn[] = ['hsl', 'rgb', 'oklch', 'oklab'];

/** The function a page's `hsla(` or `rgba(` is, or null for one a triplet isn't read for. */
export function tripletFn(name: string): TripletFn | null {
  const n = name.toLowerCase().replace(/a$/, '') as TripletFn;
  return n === 'hsl' || n === 'rgb' || n === 'oklch' || n === 'oklab' ? n : null;
}

const PART = '[+-]?(?:\\d+\\.?\\d*|\\.\\d+)(?:%|deg)?';
const TRIPLET = new RegExp(`^${PART}(?:\\s*,\\s*|\\s+)${PART}(?:\\s*,\\s*|\\s+)${PART}$`, 'i');

/** Whether a token's value is three numbers a colour function takes, apart by spaces or commas. */
export const isTriplet = (value: string): boolean => TRIPLET.test(value.trim());
