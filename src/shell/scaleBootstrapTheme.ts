import { isTransparent, sameColor } from './colors.ts';
import { near, px } from './scaleCore.ts';

// Bootstrap 5.3's default theme: the colours `text-*` and `bg-*` set and the
// corners `rounded-*` set. A project that changed its Sass variables has other
// values, and then a class is named for a value it doesn't set: `from` is still
// the class, which is the one to swap.

/** The theme colours, which `text-*` and `bg-*` share. */
const THEME_COLORS: Record<string, string> = {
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
};

const COLOR_PREFIX = { color: 'text', 'background-color': 'bg' } as const;
export type ColorProp = keyof typeof COLOR_PREFIX;

export const isColorProp = (prop: string): prop is ColorProp => prop in COLOR_PREFIX;

/** The class that gives a colour, when it's one of the theme's. */
export function themeColorClass(prop: ColorProp, value: string): string | null {
  if (prop === 'background-color' && isTransparent(value)) return 'bg-transparent';
  const name = Object.keys(THEME_COLORS).find((k) => sameColor(THEME_COLORS[k], value) === true);
  return name ? `${COLOR_PREFIX[prop]}-${name}` : null;
}

/** Whether a class sets this colour property: `text-primary` does, `text-center` doesn't. */
export function setsColor(prop: ColorProp, cls: string): boolean {
  const prefix = COLOR_PREFIX[prop];
  if (!cls.startsWith(`${prefix}-`)) return false;
  return cls.slice(prefix.length + 1) in THEME_COLORS || OTHER_COLOR_CLASSES[prop].test(cls);
}

/** `rounded-0…5`, in px (rem at 16px): `rounded` is the same corner as `rounded-2`. */
const RADII: [string, number][] = [
  ['rounded-0', 0],
  ['rounded-1', 4],
  ['rounded', 6],
  ['rounded-3', 8],
  ['rounded-4', 16],
  ['rounded-5', 32],
];
/** `rounded-pill` is 50rem, bigger than any box, so anything this big is it. */
const PILL = 800;

export const RADIUS_STEPS = [...RADII.map(([, n]) => n), PILL];

/** The class for a corner radius, when Bootstrap has one. */
export function themeRadiusClass(value: string): string | null {
  if (value.trim() === '50%') return 'rounded-circle';
  const n = px(value);
  if (n === null) return null;
  if (n >= PILL) return 'rounded-pill';
  return RADII.find(([, r]) => near(r, n))?.[0] ?? null;
}

/** Whether a class sets all four corners (`rounded-top` sets two, so it doesn't). */
export const setsRadius = (cls: string): boolean => /^rounded(-([0-5]|circle|pill))?$/.test(cls);
