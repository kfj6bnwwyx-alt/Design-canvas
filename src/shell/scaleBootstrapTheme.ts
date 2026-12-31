import { isTransparent, parseColor, sameColor, withAlpha } from '../model/colors.ts';
import type { BootstrapRadii } from '../shared/project.ts';
import { near, px } from './scaleCore.ts';

// Bootstrap 5.3's default theme: the colours `text-*` and `bg-*` set and the
// corners `rounded-*` set. A project that changed its Sass variables has other
// values, and then a class is named for a value it doesn't set: `from` is still
// the class, which is the one to swap.

/** The theme colours, which `text-*` and `bg-*` share. */
export const THEME_COLORS: Record<string, string> = {
  primary: '#0d6efd',
  secondary: '#6c757d',
  success: '#198754',
  danger: '#dc3545',
  warning: '#ffc107',
  info: '#0dcaf0',
  light: '#f8f9fa',
  dark: '#212529',
  white: '#ffffff',
  black: '#000000',
};

const EMPHASIS = '(primary|secondary|success|danger|warning|info|light|dark)';

/** Other classes that set the colour, whose values aren't one plain colour to name. */
const OTHER_COLOR_CLASSES = {
  color: new RegExp(
    `^text-(body|body-emphasis|body-secondary|body-tertiary|muted|reset|white-50|black-50|${EMPHASIS}-emphasis)$`,
  ),
  'background-color': new RegExp(`^bg-(body|body-secondary|body-tertiary|transparent|gradient|${EMPHASIS}-subtle)$`),
  'border-color': new RegExp(`^border-(${EMPHASIS}-subtle)$`),
};

const COLOR_PREFIX = { color: 'text', 'background-color': 'bg', 'border-color': 'border' } as const;
export type ColorProp = keyof typeof COLOR_PREFIX;

export const isColorProp = (prop: string): prop is ColorProp => Object.hasOwn(COLOR_PREFIX, prop);

/** The steps of `bg-opacity-*` and `text-opacity-*`, in percent: 100 is no class at all. */
const OPACITY_STEPS: Record<ColorProp, number[]> = {
  'background-color': [10, 25, 50, 75],
  color: [25, 50, 75],
  'border-color': [10, 25, 50, 75],
};

const opacityClass = (prop: ColorProp, percent: number) => `${COLOR_PREFIX[prop]}-opacity-${percent}`;

/** Whether a class is one of the opacity steps that go with this colour property. */
export const setsOpacity = (prop: ColorProp, cls: string): boolean =>
  OPACITY_STEPS[prop].some((n) => cls === opacityClass(prop, n));

/** The step a colour's alpha is, when Bootstrap has a class for it. */
const alphaStep = (prop: ColorProp, alpha: number): number | undefined =>
  OPACITY_STEPS[prop].find((n) => Math.abs(alpha * 100 - n) < 0.5);

/**
 * The class that gives a colour, when it's one of the theme's. With alpha it's the theme colour and the opacity class
 * (`bg-primary bg-opacity-50`), when the alpha is one of Bootstrap's steps; any other alpha is raw CSS.
 */
export function themeColorClass(
  prop: ColorProp,
  value: string,
  colors: Record<string, string> = THEME_COLORS,
): string | null {
  if (prop === 'background-color' && isTransparent(value)) return 'bg-transparent';
  const alpha = parseColor(value)?.a ?? 1;
  const step = alpha < 1 ? alphaStep(prop, alpha) : undefined;
  if (alpha < 1 && step === undefined) return null;
  const opaque = step === undefined ? value : withAlpha(value, 1);
  const name = opaque ? Object.keys(colors).find((k) => sameColor(colors[k], opaque) === true) : undefined;
  if (!name) return null;
  const color = `${COLOR_PREFIX[prop]}-${name}`;
  return step === undefined ? color : `${color} ${opacityClass(prop, step)}`;
}

/** Whether a class sets this colour property: `text-primary` does, `text-center` doesn't. */
export function setsColor(prop: ColorProp, cls: string, colors: Record<string, string> = THEME_COLORS): boolean {
  const prefix = COLOR_PREFIX[prop];
  if (!cls.startsWith(`${prefix}-`)) return false;
  return Object.hasOwn(colors, cls.slice(prefix.length + 1)) || OTHER_COLOR_CLASSES[prop].test(cls);
}

/** Bootstrap's own corners in px (rem at 16px): `rounded` is the same corner as `rounded-2`. */
const DEFAULT_RADII = { sm: 4, base: 6, lg: 8, xl: 16, xxl: 32, pill: 800 };

/** The corners the classes set: each class with its px, and where "bigger than any box" starts, which is `rounded-pill`. */
export interface RadiusTable {
  classes: [string, number][];
  pill: number;
  /** Every corner in order, the pill last, for stepping. */
  steps: number[];
}

/** The corners of a project: what its Sass set, else Bootstrap's. */
export function radiusTable(radii: BootstrapRadii = {}): RadiusTable {
  const r = { ...DEFAULT_RADII, ...radii };
  const classes: [string, number][] = [
    ['rounded-0', 0],
    ['rounded-1', r.sm],
    ['rounded', r.base],
    ['rounded-3', r.lg],
    ['rounded-4', r.xl],
    ['rounded-5', r.xxl],
  ];
  const steps = [...new Set([...classes.map(([, n]) => n), r.pill])].sort((a, b) => a - b);
  return { classes, pill: r.pill, steps };
}

const DEFAULT_TABLE = radiusTable();

export const RADIUS_STEPS = DEFAULT_TABLE.steps;

/** The class for a corner radius, when Bootstrap has one. */
export function themeRadiusClass(value: string, table: RadiusTable = DEFAULT_TABLE): string | null {
  if (value.trim() === '50%') return 'rounded-circle';
  const n = px(value);
  if (n === null) return null;
  if (n >= table.pill) return 'rounded-pill';
  return table.classes.find(([, r]) => near(r, n))?.[0] ?? null;
}

/** Whether a class sets all four corners (`rounded-top` sets two, so it doesn't). */
export const setsRadius = (cls: string): boolean => /^rounded(-([0-5]|circle|pill))?$/.test(cls);

/** Whether a class rounds any corner: all four, or one side's two (`rounded-top-0`). */
export const setsAnyCorner = (cls: string): boolean =>
  /^rounded(-(top|end|bottom|start))?(-([0-5]|circle|pill))?$/.test(cls);
