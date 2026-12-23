// Which widths a Tailwind variant prefix applies at (`md:`, `max-xl:`, `md:max-xl:`, `min-[900px]:`): what tells an
// unscoped edit that a class under a variant, not the base class, is the one in force on a screen.

/** The widths a variant covers: from `min` (included) up to `max` (excluded). */
export interface WidthRange {
  min: number;
  max: number;
}

const ARBITRARY = /^(min|max)-\[(\d*\.?\d+)px\]$/;

/** One variant segment as a bound, or null when it is no width (`hover`, `dark`, `min-[40rem]`, an unknown name). */
function bound(segment: string, breakpoints: Record<string, number>): Partial<WidthRange> | null {
  const arbitrary = ARBITRARY.exec(segment);
  if (arbitrary) return { [arbitrary[1]]: Number(arbitrary[2]) };
  const named = /^(min-|max-)?([\w-]+)$/.exec(segment);
  if (!named || !Object.hasOwn(breakpoints, named[2])) return null;
  return named[1] === 'max-' ? { max: breakpoints[named[2]] } : { min: breakpoints[named[2]] };
}

/**
 * The widths a variant prefix (`md:max-xl:`) applies at, or null when it isn't made only of widths: `dark:` and
 * `hover:` depend on more than the screen's size, which this can't tell. No prefix is no variant, so null too.
 */
export function widthRange(variant: string, breakpoints: Record<string, number>): WidthRange | null {
  const segments = variant.split(/:(?![^[]*\])/).filter(Boolean);
  if (!segments.length) return null;
  const range: WidthRange = { min: 0, max: Number.POSITIVE_INFINITY };
  for (const segment of segments) {
    const part = bound(segment, breakpoints);
    if (!part) return null;
    range.min = Math.max(range.min, part.min ?? 0);
    range.max = Math.min(range.max, part.max ?? Number.POSITIVE_INFINITY);
  }
  return range;
}

/** Whether a screen `width` px wide is in the range. */
export const appliesAt = (range: WidthRange, width: number): boolean => width >= range.min && width < range.max;

/** A variant that comes and goes with the pointer or the focus: `hover`, `focus-visible`, `group-hover/item`. */
const PASSING = /^((group|peer)-)?(hover|focus(-visible|-within)?|active)(\/[\w-]+)?$/;

/** Whether a variant prefix (`dark:hover:`) applies only while the element is pointed at, focused or pressed. */
export const isPassing = (variant: string): boolean => variant.split(/:(?![^[]*\])/).some((s) => PASSING.test(s));

/** A class's variant prefix (`dark:md:` of `dark:md:p-6`), empty for a plain one: cut at the `:`s outside brackets. */
export function variantPrefix(cls: string): string {
  const parts = cls.split(/:(?![^[]*\])/);
  return parts.length > 1 ? `${parts.slice(0, -1).join(':')}:` : '';
}
