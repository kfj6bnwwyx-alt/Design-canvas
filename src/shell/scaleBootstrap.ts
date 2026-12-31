import type { BootstrapTheme } from '../shared/project.ts';
import type { StyleProp } from '../shared/protocol.ts';
import { BORDER_STEPS, borderShadowClass, borderShadowCurrent } from './scaleBootstrapBorder.ts';
import {
  type ColorProp,
  isColorProp,
  type RadiusTable,
  radiusTable,
  setsAnyCorner,
  setsColor,
  setsOpacity,
  THEME_COLORS,
  themeColorClass,
  themeRadiusClass,
} from './scaleBootstrapTheme.ts';
import { type CssScale, near, px, stepOnScale, stepRaw } from './scaleCore.ts';
import { BOOTSTRAP_SHADOWS } from './shadows.ts';
import { classesOf, type Kind, normalValue, PROPS } from './styleProps.ts';

/** Bootstrap 5's default spacers, 0–5, in px. */
const BS_SPACERS = [0, 4, 8, 16, 24, 48];
/** `fs-1…6` at full size (≥1200px wide). */
const BS_FONT_SIZES = [40, 32, 28, 24, 20, 16];
/** `opacity-0…100`, in percent, the field's unit. */
const OPACITY_PERCENTS = [0, 25, 50, 75, 100];

/** What each kind steps along; a kind that isn't here has no scale, and steps raw. */
const stepsFor = ({ spacers, fontSizes, radii }: Resolved): Partial<Record<Kind, number[]>> => ({
  'font-size': [...new Set(fontSizes)].sort((a, b) => a - b),
  // Margins too: Bootstrap 5 has no negative margin utilities by default, so they stop at 0.
  spacing: spacers,
  margin: spacers,
  gap: spacers,
  opacity: OPACITY_PERCENTS,
  radius: radii.steps,
  'border-width': BORDER_STEPS,
});

/** What a project's own Sass has changed of the values the scale names: Bootstrap's defaults where it hasn't. */
interface Resolved {
  spacers: number[];
  colors: Record<string, string>;
  /** `fs-1…6` in px, in order. */
  fontSizes: number[];
  radii: RadiusTable;
}

function currentClass(prop: StyleProp, classes: string, colors: Record<string, string>): string | null {
  const list = classes.split(/\s+/);
  const spec = PROPS[prop];
  const bordered = borderShadowCurrent(prop, list);
  if (bordered !== undefined) return bordered;
  const own = classesOf(prop, 'bs');
  const hit = list.find((c) => own.includes(c) || spec.alsoSetBy?.bs?.test(c));
  if (hit) return hit;
  const themed = themedClass(prop, list, colors);
  if (themed !== undefined) return themed;
  for (const prefix of spec.bs) {
    const pattern = new RegExp(`^${prefix}-(\\d+|auto)$`);
    const found = list.find((c) => pattern.test(c));
    if (found) return found;
  }
  return null;
}

/** The class that sets a colour or a corner radius from the theme: null when none, undefined for any other property. */
function themedClass(prop: StyleProp, list: string[], colors: Record<string, string>): string | null | undefined {
  if (isColorProp(prop)) return colorClasses(prop, list, colors);
  if (prop === 'border-radius') return list.filter(setsAnyCorner).join(' ') || null;
  return undefined;
}

/** The class that sets a colour, with the opacity class beside it when it has one: they swap together. */
function colorClasses(prop: ColorProp, list: string[], colors: Record<string, string>): string | null {
  const color = list.find((c) => setsColor(prop, c, colors));
  if (!color) return null;
  const opacity = list.find((c) => setsOpacity(prop, c));
  return opacity ? `${color} ${opacity}` : color;
}

function bsClass(prop: StyleProp, value: string, { spacers, colors, fontSizes, radii }: Resolved): string | null {
  const spec = PROPS[prop];
  const v = normalValue(prop, value);
  const row = spec.values?.[v]?.bs;
  if (row) return row;
  const bordered = borderShadowClass(prop, v);
  if (bordered !== undefined) return bordered;
  if (isColorProp(prop)) return themeColorClass(prop, v, colors);
  if (prop === 'border-radius') return themeRadiusClass(v, radii);
  const prefix = spec.bs[0];
  const n = px(v);
  if (!prefix || n === null) return null;
  if (spec.kind === 'font-size') {
    const i = fontSizes.findIndex((size) => near(size, n));
    return i >= 0 ? `fs-${i + 1}` : null;
  }
  // Negative margins aren't in Bootstrap 5's default build.
  const i = spacers.findIndex((s) => near(s, n));
  return i >= 0 ? `${prefix}-${i}` : null;
}

/**
 * Bootstrap's utilities only go up from a breakpoint (`pt-md-4`), so a change
 * limited to one device's range can't be a class: those stay raw CSS. Colours
 * and radii are classes when they're the default theme's and raw CSS when not,
 * with no warning either way; a colour's alpha is `bg-opacity-*` or `text-opacity-*`
 * beside the colour's class when it's one of Bootstrap's steps, and raw CSS when not. Line
 * height (`lh-*`) is relative to the font size, so it stays raw too, as do
 * sizes: `w-50` is a utility, but no scale runs through px.
 */
export function bootstrapScaleFor(theme: BootstrapTheme = {}): CssScale {
  const resolved: Resolved = {
    spacers: theme.spacers ?? BS_SPACERS,
    colors: { ...THEME_COLORS, ...theme.colors },
    fontSizes: theme.fontSizes ?? BS_FONT_SIZES,
    radii: radiusTable(theme.radii),
  };
  const steps = stepsFor(resolved);
  return {
    css: 'bootstrap',
    shadows: BOOTSTRAP_SHADOWS,
    describe: (prop, value, scope) => (scope ? value : (bsClass(prop, value, resolved) ?? value)),
    current: (prop, classes, scope) => (scope ? null : currentClass(prop, classes, resolved.colors)),
    onScale: (prop, value) => !!PROPS[prop].bsRaw || bsClass(prop, value, resolved) !== null,
    step: (prop, value, count) => {
      const list = steps[PROPS[prop].kind];
      return list ? stepOnScale(list, value, count) : stepRaw(prop, value, count);
    },
  };
}

/** Bootstrap's own scale, for a project whose Sass changes none of it. */
export const bootstrapScale: CssScale = bootstrapScaleFor();
