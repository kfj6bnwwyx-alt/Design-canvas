import { compactRgb, isTransparent, parseColor, wellHex } from '../model/colors.ts';
import type { Scope } from '../model/edits.ts';
import type { ProbeAsk } from '../shared/classProbe.ts';
import { cornersOf, type Four } from '../shared/corners.ts';
import type { TailwindTheme } from '../shared/project.ts';
import type { StyleProp } from '../shared/protocol.ts';
import { covers } from '../shared/themeNames.ts';
import { tokenUse } from '../shared/tokens.ts';
import { cornerClasses } from './cornerClasses.ts';
import {
  type CssScale,
  fmt,
  ladderRun,
  near,
  px,
  sortedScale,
  stepOnLadder,
  stepOnScale,
  stepRaw,
  type Was,
} from './scaleCore.ts';
import { keptName } from './scaleTailwindAlpha.ts';
import {
  BORDER_NOT_COLOR,
  BORDER_STEPS,
  borderColorClasses,
  borderWidthClass,
  borderWidthClasses,
  shadowClass,
  shadowClasses,
} from './scaleTailwindBorder.ts';
import { escapedName, negativeTokenClass, tokenClass } from './scaleTailwindTokens.ts';
import { type NamedShadow, shadowList, TAILWIND_3_SHADOWS, TAILWIND_4_SHADOWS } from './shadows.ts';
import { classesOf, type Kind, normalValue, PROPS } from './styleProps.ts';
import { isDefaultColor } from './tailwindColors.ts';
import { appliesAt, isPassing, variantPrefix, widthRange } from './widthVariants.ts';

/** Class tokens with their variant prefix split off: `md:max-xl:pt-4` → `md:max-xl:` + `pt-4`. */
function tokens(classes: string): { variant: string; base: string }[] {
  return classes
    .split(/\s+/)
    .filter(Boolean)
    .map((c) => {
      // The last `:` outside brackets ends the variant (`[&:hover]:p-2` keeps its bracket).
      let depth = 0;
      let cut = -1;
      for (let i = 0; i < c.length; i++) {
        if (c[i] === '[') depth++;
        else if (c[i] === ']') depth--;
        else if (c[i] === ':' && depth === 0) cut = i;
      }
      const base = c.slice(cut + 1).replace(/^!|!$/g, '');
      return { variant: c.slice(0, cut + 1), base };
    });
}

/** Spacing keys of the default scale (v3's whole scale; v4 accepts any multiple of 0.25 but steps through these). */
const SPACING_KEYS = [
  0, 0.5, 1, 1.5, 2, 2.5, 3, 3.5, 4, 5, 6, 7, 8, 9, 10, 11, 12, 14, 16, 20, 24, 28, 32, 36, 40, 44, 48, 52, 56, 60, 64,
  72, 80, 96,
];
/** Above the spacing keys sizes keep going in widening steps, in the same units: `w-320` is a real class in v4. */
const SIZE_KEYS = [...ladderRun(104, 256, 8), ...ladderRun(272, 480, 16), ...ladderRun(512, 960, 32)];
const TEXT_SIZES: Record<string, number> = {
  xs: 12,
  sm: 14,
  base: 16,
  lg: 18,
  xl: 20,
  '2xl': 24,
  '3xl': 30,
  '4xl': 36,
  '5xl': 48,
  '6xl': 60,
  '7xl': 72,
  '8xl': 96,
  '9xl': 128,
};
const BREAKPOINTS: Record<string, number> = { sm: 640, md: 768, lg: 1024, xl: 1280, '2xl': 1536 };
/** v3's fixed `leading-3…10`, in rem steps of 0.25 (4px). */
const V3_LEADING = [3, 4, 5, 6, 7, 8, 9, 10];

/** `rounded-full`: 9999px in v3, `calc(infinity * 1px)` in v4, so anything this big is it. */
const FULL_RADIUS = 9999;
/** Tailwind 3's and 4's named radii, in px. They disagree on `sm` and which has `xs`; '' is v3's bare `rounded`. */
const RADII_V3: Record<string, number> = { none: 0, sm: 2, '': 4, md: 6, lg: 8, xl: 12, '2xl': 16, '3xl': 24 };
const RADII_V4: Record<string, number> = {
  none: 0,
  xs: 2,
  sm: 4,
  md: 6,
  lg: 8,
  xl: 12,
  '2xl': 16,
  '3xl': 24,
  '4xl': 32,
};

/** Every opacity Tailwind names, by fives: in percent, the field's unit. */
const OPACITY_PERCENTS = ladderRun(0, 100, 5);

const NOT_ASKED: ReadonlyMap<string, boolean> = new Map();

/** A project's Tailwind, with its theme laid over the defaults. */
interface Tailwind {
  unit: number;
  v4: boolean;
  sizes: Record<string, number>;
  breakpoints: Record<string, number>;
  radii: Record<string, number>;
  /** v3's `theme.spacing` keys the project added or changed (`18` = 72px): over the default keys. In v4, its named `--spacing-*` steps. */
  keys: Record<string, number>;
  /** v4 `--spacing-*` names the theme declares, whatever their values. */
  spacingTokens: Set<string>;
  /** The named shadows: Tailwind's own with the project's over them. */
  shadows: NamedShadow[];
  /** v4 `--shadow-*` names the theme declares. */
  shadowTokens: Set<string>;
  /** v4 `--leading-*` names. */
  leadings: Set<string>;
  /** Names in the project's palette, from its theme. */
  colors: Set<string>;
  /** The palette is every colour the project adds: a name in neither it nor Tailwind's own is no colour. */
  paletteRead: boolean;
  /** v3 config tables set outside `extend`: Tailwind's own spacing keys and colours are gone, and so are its own radii. */
  spacingReplaced: boolean;
  /** v4 with no `--spacing`: only named steps and `-px` are classes, no number is. */
  noSpacing: boolean;
  colorsReplaced: boolean;
  /** Whether a v4 theme took away the name (`color-red-500`, no leading `--`), Tailwind's own included. */
  removed: (name: string) => boolean;
  /** `rounded-full` is a class: Tailwind's own, or one the config that replaced the radii kept. */
  fullRadius: boolean;
  /** What the live page said of a class (`bg-noise`): whether it sets a colour. Only names nothing else tells are asked. */
  probed: ReadonlyMap<string, boolean>;
}

/** A named table: Tailwind's own with the project's over it, or the project's alone where its config replaced them. */
const tableOf = (own: Record<string, number> | undefined, defaults: Record<string, number>, replaced: boolean) =>
  replaced ? { ...own } : { ...defaults, ...own };

function themed(theme: TailwindTheme, probed: ReadonlyMap<string, boolean> = NOT_ASKED): Tailwind {
  const replaced = new Set(theme.replaces);
  const v4 = theme.version === 4;
  const removed = (name: string) => (theme.removed ?? []).some((reset) => covers(reset, name));
  const left = <T>(table: Record<string, T>, namespace: string): Record<string, T> =>
    Object.fromEntries(Object.entries(table).filter(([name]) => !removed(`${namespace}-${name}`)));
  // `rounded-none` is a class of Tailwind 4's own, not a name of its theme.
  const defaultRadii = v4 ? { ...left(RADII_V4, 'radius'), none: 0 } : RADII_V3;
  const radii = tableOf(theme.radius, defaultRadii, replaced.has('radius'));
  const defaultShadows = v4 ? left(TAILWIND_4_SHADOWS, 'shadow') : TAILWIND_3_SHADOWS;
  return {
    unit: theme.spacing ?? 4,
    shadows: shadowList(theme.shadows, defaultShadows, replaced.has('shadow')),
    shadowTokens: new Set(Object.keys(theme.shadows ?? {})),
    v4,
    sizes: tableOf(theme.text, left(TEXT_SIZES, 'text'), replaced.has('text')),
    breakpoints: tableOf(theme.breakpoints, left(BREAKPOINTS, 'breakpoint'), replaced.has('breakpoints')),
    radii,
    keys: v4 ? { ...theme.spacingNames } : { ...theme.spacingKeys },
    spacingTokens: new Set(theme.spacingTokens),
    leadings: new Set(theme.leadings),
    colors: new Set(theme.colors),
    paletteRead: theme.paletteRead === true,
    spacingReplaced: replaced.has('spacing') || theme.noSpacing === true,
    noSpacing: theme.noSpacing === true,
    colorsReplaced: replaced.has('colors'),
    removed,
    fullRadius: !replaced.has('radius') || Object.hasOwn(radii, 'full'),
    probed,
  };
}

/** A value as a class, and whether that's on the scale rather than an arbitrary value. */
interface ClassFor {
  cls: string;
  on: boolean;
}
const named = (cls: string): ClassFor => ({ cls, on: true });
const arbitrary = (cls: string): ClassFor => ({ cls, on: false });
const underscored = (value: string) => value.trim().replace(/\s+/g, '_');
const whole = (n: number) => Number.isInteger(Math.round(n * 1000) / 1000);

const opacityClass = (value: string) => {
  const opacity = Number(value);
  const percent = opacity * 100;
  // `opacity: 2` is valid CSS, clamped to 1, but `opacity-200` isn't a thing on any scale.
  const onFives = opacity >= 0 && opacity <= 1 && whole(percent) && Math.round(percent) % 5 === 0;
  return onFives ? named(`opacity-${fmt(percent)}`) : arbitrary(`opacity-[${value}]`);
};

/** Opacities v3 names by default, in percent: `bg-red-500/30` works, `/37` needs an arbitrary value. */
const V3_ALPHAS = [0, 5, 10, 20, 25, 30, 40, 50, 60, 70, 75, 80, 90, 95, 100];

/** Tailwind's way to say a colour's alpha: `/50`, or `/[0.375]` where its scale has no such step. */
function alphaModifier({ v4 }: Tailwind, alpha: number): string {
  const percent = alpha * 100;
  const whole = Math.round(percent);
  const named = near(percent, whole) && (v4 || V3_ALPHAS.includes(whole));
  return named ? `/${whole}` : `/[${fmt(alpha)}]`;
}

/**
 * The canvas can't see the project's palette values, so it can't call a colour
 * off it: a picked colour goes as an arbitrary value, unflagged, and Claude uses
 * the palette's name when it has this same colour (server/mcp/instructions.ts).
 * A colour with alpha keeps it as Tailwind's modifier: `bg-[#1f6feb]/50`.
 */
const colorClass = (tw: Tailwind, prefix: string, value: string) => {
  if (isTransparent(value) && hasKeywordColor(tw, 'transparent')) return named(`${prefix}-transparent`);
  if (value.toLowerCase() === 'currentcolor' && hasKeywordColor(tw, 'current')) return named(`${prefix}-current`);
  // A hex or `rgb()` colour's alpha is Tailwind's modifier; another notation is kept whole, as it was written.
  const alpha = /^(rgba?\(|#)/i.test(value.trim()) ? parseColor(value)?.a : undefined;
  const hex = wellHex(value);
  if (alpha !== undefined && alpha < 1 && hex) return named(`${prefix}-[${hex}]${alphaModifier(tw, alpha)}`);
  return named(`${prefix}-[${compactRgb(value) ?? underscored(value)}]`);
};

/** `bg-transparent`, `bg-current`: Tailwind's own colours, which a config that replaced the palette has to name itself. */
const hasKeywordColor = ({ colorsReplaced, colors }: Tailwind, name: string) => !colorsReplaced || colors.has(name);

const oneRadius = (tw: Tailwind, value: string): ClassFor => {
  const use = tokenUse(value);
  const token = use && tokenClass(tw, 'border-radius', use.name);
  if (token) return named(token);
  const { radii, fullRadius } = tw;
  const n = px(value);
  if (n !== null && n >= FULL_RADIUS && fullRadius) return named('rounded-full');
  const name = n === null ? undefined : Object.keys(radii).find((k) => near(radii[k], n));
  if (name === undefined) return arbitrary(`rounded-[${underscored(value)}]`);
  return named(name ? `rounded-${name}` : 'rounded');
};

/** A radius as one class, or as the few that round its corners apart, space between them; oval ones are arbitrary. */
function radiusClass(tw: Tailwind, value: string): ClassFor {
  const corners = cornersOf(value);
  if (!corners || corners.every((c) => c === corners[0])) return oneRadius(tw, corners?.[0] ?? value);
  const each = corners.map((c) => oneRadius(tw, c));
  return {
    cls: cornerClasses(each.map((e) => e.cls) as Four).join(' '),
    on: each.every((e) => e.on),
  };
}

const textSizeClass = ({ sizes }: Tailwind, n: number) => {
  const name = Object.keys(sizes).find((k) => near(sizes[k], n));
  return name ? named(`text-${name}`) : arbitrary(`text-[${fmt(n)}px]`);
};

const leadingClass = ({ v4, unit, noSpacing }: Tailwind, n: number) => {
  const k = n / (v4 ? unit : 4);
  const numbered = !noSpacing && whole(k) && (v4 || V3_LEADING.includes(k));
  return numbered ? named(`leading-${fmt(k)}`) : arbitrary(`leading-[${fmt(n)}px]`);
};

/** Spacing, margin, gap: n units of the spacing scale; margins may be negative. */
const spacingClass = ({ v4, unit, keys, spacingReplaced, noSpacing }: Tailwind, prefix: string, n: number) => {
  const sign = n < 0 ? '-' : '';
  const abs = Math.abs(n);
  const own = Object.keys(keys).find((k) => near(keys[k], abs));
  if (own !== undefined) return named(`${sign}${prefix}-${own}`);
  // `p-px` is a class of v4's own, unit or not; v3 has it from its spacing scale.
  if (near(abs, 1) && (v4 ? noSpacing : !spacingReplaced)) return named(`${sign}${prefix}-px`);
  const quarter = Math.round((abs / unit) * 4) / 4;
  // A default key the project gave another value no longer means this one.
  const onScale = v4 ? !noSpacing : !spacingReplaced && SPACING_KEYS.includes(quarter) && !(fmt(quarter) in keys);
  return near(abs / unit, quarter) && onScale
    ? named(`${sign}${prefix}-${fmt(quarter)}`)
    : arbitrary(`${sign}${prefix}-[${fmt(abs)}px]`);
};

/** Like spacing, but v3's scale stops at `w-96`: above that there's no scale to be off, only arbitrary values. */
function sizeClass(tw: Tailwind, prefix: string, n: number): ClassFor {
  const found = spacingClass(tw, prefix, n);
  return !tw.v4 && n > SPACING_KEYS[SPACING_KEYS.length - 1] * 4 ? named(found.cls) : found;
}

function lengthClass(tw: Tailwind, prop: StyleProp, value: string): ClassFor {
  const { kind, tw: prefixes } = PROPS[prop];
  const prefix = prefixes[0];
  const n = px(value);
  if (n === null) return arbitrary(`${prefix}-[${underscored(value)}]`);
  if (kind === 'font-size') return textSizeClass(tw, n);
  if (kind === 'line-height') return leadingClass(tw, n);
  return kind === 'size' ? sizeClass(tw, prefix, n) : spacingClass(tw, prefix, n);
}

function classFor(tw: Tailwind, prop: StyleProp, value: string): ClassFor {
  const use = tokenUse(value);
  const token = use && tokenClass(tw, prop, use.name);
  // A token is a name the page gave the value: never off the scale, whatever it comes to.
  if (token) return named(token);
  const negative = negativeTokenClass(tw, prop, value);
  if (negative) return named(negative);
  const spec = PROPS[prop];
  const v = normalValue(prop, value);
  const row = spec.values?.[v]?.tw;
  if (row) return named(row);
  if (spec.kind === 'keyword') return arbitrary(`[${prop}:${use ? `var(${escapedName(use.name)})` : underscored(v)}]`);
  if (spec.kind === 'opacity') return opacityClass(v);
  if (spec.kind === 'color') return colorClass(tw, spec.tw[0], v);
  if (spec.kind === 'radius') return radiusClass(tw, v);
  if (spec.kind === 'border-width') return borderWidthClass(tw.v4, v);
  if (spec.kind === 'shadow') return shadowClass(tw.shadows, v);
  if (spec.kind === 'font-weight') return arbitrary(`font-[${v}]`);
  return lengthClass(tw, prop, v);
}

/** The variable a named Tailwind 4 size or radius is (`text-xl`: `--text-xl`); none for the rest, `rounded-none` and `-full` included. */
function themeVariable({ v4, sizes, radii, fullRadius }: Tailwind, prop: StyleProp, value: string): string | undefined {
  const { kind } = PROPS[prop];
  const n = px(value);
  if (!v4 || n === null || (kind !== 'font-size' && kind !== 'radius')) return undefined;
  if (kind === 'font-size') {
    const name = Object.keys(sizes).find((k) => near(sizes[k], n));
    return name ? `--text-${name}` : undefined;
  }
  if (n >= FULL_RADIUS && fullRadius) return undefined;
  const name = Object.keys(radii).find((k) => near(radii[k], n));
  return name && name !== 'none' ? `--radius-${name}` : undefined;
}

/** One end of a device range as a variant: the breakpoint where it lines up, or else an arbitrary width. */
function widthVariant({ breakpoints }: Tailwind, width: number, prefix: string): string {
  const name = Object.keys(breakpoints).find((k) => near(breakpoints[k], width));
  return name ? `${prefix}${name}:` : `${prefix || 'min-'}[${fmt(width)}px]:`;
}

/** `md:max-xl:` for a device range, using the project's breakpoints where they line up. */
function variantFor(tw: Tailwind, scope: Scope | null): string {
  if (!scope) return '';
  const min = /min-width:\s*([\d.]+)px/.exec(scope.media);
  const max = /max-width:\s*([\d.]+)px/.exec(scope.media);
  // Device ranges end just under the next width (767.98px): the breakpoint is the next whole px.
  return (
    (min ? widthVariant(tw, Number(min[1]), '') : '') + (max ? widthVariant(tw, Math.ceil(Number(max[1])), 'max-') : '')
  );
}

/** What Tailwind reads as a length, not a colour, inside `text-[…]`. */
const ARBITRARY_LENGTH = /^\[(length:|(clamp|calc|min|max)\(|[\d.]+(px|rem|em|%|vw|vh|ch)\])/;
const ARBITRARY_COLOR = /^\[(#|color:|--|(rgba?|hsla?|hwb|oklch|oklab|lab|lch|color|color-mix|var)\(|[a-z]+\])/;
/** A theme colour's name: `red-500`, or one the project added, like `brand-50` or `muted-foreground`. */
const COLOR_NAME = /^[a-z]+(-[a-z0-9]+)*$/;
/**
 * Tailwind's own `bg-*` and `text-*` families that aren't colours. A name in the
 * project's palette is a colour whatever it's called. For any other name, when
 * the palette is known to be whole (`paletteRead`), it's a colour only if it's
 * one of Tailwind's own (`tailwindColors.ts`); when it isn't known (a plugin,
 * a spread, a theme the canvas couldn't find), the name's shape can't rule
 * these out, so they're checked by exclusion and anything else is a colour.
 */
const OTHER_UTILITIES = new Set(
  'auto balance blend bottom center clip conic contain cover ellipsis end fixed gradient justify left linear local no none nowrap opacity origin position pretty radial repeat right scroll shadow size start top wrap'.split(
    ' ',
  ),
);

/** Keywords v4 has classes for whatever its theme says; `black` and `white` are names of the theme. */
const STATIC_COLORS: ReadonlySet<string> = new Set(['transparent', 'current', 'inherit']);

/** Whether a name is one of Tailwind's own colours that this project's theme hasn't taken away. */
const isOwnColor = ({ v4, removed }: Tailwind, name: string) =>
  isDefaultColor(name, v4) && (STATIC_COLORS.has(name) || !removed(`color-${name}`));

/** Whether what follows `bg-` or `text-` is a colour. */
function isColor(tw: Tailwind, v: string, prefix: string): boolean {
  const { colors, sizes, paletteRead, colorsReplaced } = tw;
  // `border-2`, `border-t` and `border-dashed` are widths and styles.
  if (prefix === 'border' && BORDER_NOT_COLOR.test(v)) return false;
  if (v.startsWith('[')) return ARBITRARY_COLOR.test(v);
  // v4's shorthand for a variable: `bg-(--brand)`; a type hint says it's something else.
  if (v.startsWith('(')) return v.startsWith('(--') || v.startsWith('(color:');
  const name = v.split('/')[0];
  if (colors.has(name)) return true;
  // A palette the config replaced, written out whole, has nothing of Tailwind's own, not even `white`.
  if (paletteRead && colorsReplaced) return false;
  if (isOwnColor(tw, name)) return true;
  if (paletteRead) return false;
  if (Object.hasOwn(sizes, name)) return false;
  // A name no theme the canvas read names, which the live page was asked about: what it says beats the guess below.
  const answered = tw.probed.get(`${prefix}-${name}`);
  if (answered !== undefined) return answered;
  // One of Tailwind's own that the theme took away: only a plugin or a sheet not read could give it back.
  if (isDefaultColor(name, tw.v4)) return false;
  return COLOR_NAME.test(name) && !OTHER_UTILITIES.has(name.split('-')[0]);
}

/**
 * The classes among `classes` whose colour-ness is only a guess: a `bg-*` or `text-*` name that the theme doesn't name,
 * that isn't one of Tailwind's own colours or sizes or another of its utilities, in a project whose palette isn't known
 * to be whole (`paletteRead`). Those are what the live page is asked about (`bg-noise`: is it a colour?).
 */
export function colorGuesses(theme: TailwindTheme, classes: string): ProbeAsk[] {
  const tw = themed(theme);
  if (tw.paletteRead) return [];
  const asks = new Map<string, ProbeAsk>();
  for (const { base } of tokens(classes)) {
    const m = /^(bg|text)-([^/]+)/.exec(base);
    const name = m?.[2];
    if (!m || !name || !COLOR_NAME.test(name) || tw.colors.has(name)) continue;
    if (isOwnColor(tw, name) || Object.hasOwn(tw.sizes, name) || OTHER_UTILITIES.has(name.split('-')[0])) continue;
    const cls = `${m[1]}-${name}`;
    asks.set(cls, { cls, prop: m[1] === 'bg' ? 'background-color' : 'color' });
  }
  return [...asks.values()];
}

/** Whether what follows a prefix is a value of this kind: `text-` and `bg-` have several uses. */
function isValueOf(tw: Tailwind, prop: StyleProp, v: string): boolean {
  switch (PROPS[prop].kind) {
    case 'font-size':
      return Object.hasOwn(tw.sizes, v.split('/')[0]) || ARBITRARY_LENGTH.test(v);
    case 'font-weight':
      return /^\[\d+\]$/.test(v);
    case 'radius':
      return Object.hasOwn(tw.radii, v) || (v === 'full' && tw.fullRadius) || v.startsWith('[') || v.startsWith('(--');
    case 'opacity':
      return /^\d+(\.\d+)?$/.test(v) || v.startsWith('[');
    case 'color':
      return isColor(tw, v, PROPS[prop].tw[0]);
    default:
      return true;
  }
}

/** `rounded`, and what it may name before its value: sides, corners and their logical names. */
const RADIUS_UTILITY = /^rounded(?:-(?:tl|tr|br|bl|ss|se|es|ee|t|r|b|l|s|e))?(?=-|$)/;

/** Every class that rounds a corner, as the element has them: an edit takes all of them out. */
function radiusClasses(tw: Tailwind, here: { variant: string; base: string }[]): string | null {
  const found = here.filter(({ base }) => {
    const utility = RADIUS_UTILITY.exec(base)?.[0];
    if (!utility) return false;
    return base === utility || isValueOf(tw, 'border-radius', base.slice(utility.length + 1));
  });
  return found.map((t) => t.variant + t.base).join(' ') || null;
}

/** The class in `classes` that sets a property, in this variant; for a radius, every one, space between them. */
function currentClass(tw: Tailwind, prop: StyleProp, classes: string, want: string): string | null {
  const here = tokens(classes).filter((t) => t.variant === want);
  const spec = PROPS[prop];
  if (spec.kind === 'border-width') return borderWidthClasses(here);
  if (spec.kind === 'shadow') return shadowClasses(here, tw.shadows);
  if (spec.kind === 'radius') return radiusClasses(tw, here);
  if (prop === 'border-color') return borderColorClasses(here, (rest) => isValueOf(tw, prop, rest));
  const own = classesOf(prop, 'tw');
  const hit = here.find((t) => own.includes(t.base) || spec.alsoSetBy?.tw?.test(t.base));
  if (hit) return hit.variant + hit.base;
  // Narrowest first: `pt-2` beats `py-4` beats `p-6` for padding-top.
  for (const prefix of spec.tw) {
    const pattern = new RegExp(`^-?${prefix}-(.+)$`);
    const found = here.find((t) => {
      const m = pattern.exec(t.base);
      return !!m && isValueOf(tw, prop, m[1]);
    });
    if (found) return found.variant + found.base;
  }
  return null;
}

/** The default spacing keys in px, less those the project gave another value. */
const defaultKeys = ({ unit, keys, spacingReplaced }: Tailwind) =>
  spacingReplaced ? [] : SPACING_KEYS.filter((k) => !(String(k) in keys)).map((k) => k * unit);

/** The scale of sizes: the spacing keys, then on up. Never ends: see stepOnLadder. */
const sizeLadder = (tw: Tailwind) =>
  sortedScale([...defaultKeys(tw), ...SIZE_KEYS.map((k) => k * tw.unit), ...Object.values(tw.keys)]);

/** The scale to step a property along; null when it has none. */
function stepsFor(tw: Tailwind, kind: Kind): number[] | null {
  const spacing = sortedScale([
    ...defaultKeys(tw),
    ...((tw.v4 ? tw.noSpacing : !tw.spacingReplaced) ? [1] : []),
    ...Object.values(tw.keys),
  ]);
  switch (kind) {
    case 'spacing':
    case 'gap':
      return spacing;
    case 'margin':
      return [
        ...spacing
          .filter((v) => v > 0)
          .map((v) => -v)
          .reverse(),
        ...spacing,
      ];
    case 'font-size':
      return sortedScale(Object.values(tw.sizes));
    case 'radius':
      return sortedScale([...Object.values(tw.radii), ...(tw.fullRadius ? [FULL_RADIUS] : [])]);
    case 'line-height':
      if (tw.noSpacing) return null;
      return tw.v4
        ? [2, 3, 4, 5, 6, 7, 8, 9, 10, 11, 12, 14, 16].map((k) => k * tw.unit)
        : V3_LEADING.map((k) => k * 4);
    case 'opacity':
      return OPACITY_PERCENTS;
    case 'border-width':
      return BORDER_STEPS;
    default:
      return null;
  }
}

function stepFor(tw: Tailwind, prop: StyleProp, value: number, steps: number): number {
  const { kind } = PROPS[prop];
  // With no unit there is no ladder to carry on up: a size steps through the named steps like any other.
  if (kind === 'size' && !tw.noSpacing) return stepOnLadder(sizeLadder(tw), value, steps);
  const list = stepsFor(tw, kind === 'size' ? 'spacing' : kind);
  return list ? stepOnScale(list, value, steps) : stepRaw(prop, value, steps);
}

/** The class for a value in this scope: the colour's own name when only its alpha changed, else what the scale makes of it. */
function describeClass(
  tw: Tailwind,
  prop: StyleProp,
  value: string,
  scope: Scope | null,
  was: Was | undefined,
): string {
  const variant = variantFor(tw, scope);
  const keeping = {
    isColor: (name: string) => isColor(tw, name, PROPS[prop].tw[0]),
    modifier: (alpha: number) => alphaModifier(tw, alpha),
  };
  const kept = was && PROPS[prop].kind === 'color' && keptName(keeping, PROPS[prop].tw[0], variant, value, was);
  if (kept) return kept;
  return classFor(tw, prop, value)
    .cls.split(' ')
    .map((cls) => variant + cls)
    .join(' ');
}

/** One class of those that set the property: what a change is told it is overridden by. */
const firstClass = (tw: Tailwind, prop: StyleProp, classes: string, variant: string): string | null =>
  currentClass(tw, prop, classes, variant)?.split(' ')[0] ?? null;

/** The class a width variant that applies at `width` sets `prop` with: from the highest breakpoint in force. */
function inForceClass(tw: Tailwind, prop: StyleProp, classes: string, width: number): string | null {
  const variants = new Set(tokens(classes).map((t) => t.variant));
  let best: { cls: string; min: number } | null = null;
  for (const variant of variants) {
    const range = widthRange(variant, tw.breakpoints);
    if (!range || !appliesAt(range, width)) continue;
    const cls = firstClass(tw, prop, classes, variant);
    if (cls && (!best || range.min >= best.min)) best = { cls, min: range.min };
  }
  return best?.cls ?? null;
}

/** The first class under `hover:`, `focus:`, `active:` or the like that sets `prop`. */
function passingClass(tw: Tailwind, prop: StyleProp, classes: string): string | null {
  for (const { variant } of tokens(classes)) {
    const cls = isPassing(variant) ? firstClass(tw, prop, classes, variant) : null;
    if (cls) return cls;
  }
  return null;
}

/** Whether a class carries a width variant that applies at `width`. */
function classAppliesAt(tw: Tailwind, cls: string, width: number): boolean {
  const range = widthRange(tokens(cls)[0]?.variant ?? '', tw.breakpoints);
  return range !== null && appliesAt(range, width);
}

export function tailwindScale(theme: TailwindTheme, probed?: ReadonlyMap<string, boolean>): CssScale {
  const tw = themed(theme, probed);
  return {
    css: 'tailwind',
    shadows: tw.shadows,
    describe: (prop, value, scope, was) => describeClass(tw, prop, value, scope, was),
    current: (prop, classes, scope) => currentClass(tw, prop, classes, variantFor(tw, scope)),
    inForce: (prop, classes, width) => inForceClass(tw, prop, classes, width),
    passing: (prop, classes) => passingClass(tw, prop, classes),
    appliesAt: (cls, width) => classAppliesAt(tw, cls, width),
    stateVariant: (cls) => !!variantPrefix(cls) && widthRange(variantPrefix(cls), tw.breakpoints) === null,
    onScale: (prop, value) => classFor(tw, prop, value).on,
    themeToken: (prop, value) => themeVariable(tw, prop, value),
    step: (prop, value, steps) => stepFor(tw, prop, value, steps),
  };
}
