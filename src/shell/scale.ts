import type { CssFramework } from '../shared/edit.ts';
import type { ProjectInfo, TailwindTheme } from '../shared/project.ts';
import type { StyleProp } from '../shared/protocol.ts';
import { rgbToHex } from './colors.ts';
import type { Scope } from './edits.ts';

/**
 * How a CSS framework expresses and steps a property (SPEC.md section 3):
 * raw CSS, Tailwind (theme scale, class swaps like `pt-3 → pt-4`) or
 * Bootstrap (`0–5` spacing, `fs-1…6`), picked by framework detection.
 */
export interface CssScale {
  css: CssFramework;
  /**
   * The payload value for a CSS value: a class (`pt-4`, `md:max-xl:pt-4`) when
   * the framework can express it, an arbitrary-value class (`pt-[13px]`) or the
   * raw value when it can't.
   */
  describe(prop: StyleProp, value: string, scope: Scope | null): string;
  /** The class on the element that sets `prop` in this scope today, or null (then `from` is the CSS value). */
  current(prop: StyleProp, classes: string, scope: Scope | null): string | null;
  /** Whether `value` is on the framework's scale; false flags an edit for the guardrails. */
  onScale(prop: StyleProp, value: string): boolean;
  /** The next value in px when stepping `value` by `steps` (negative = down). */
  step(prop: StyleProp, value: number, steps: number): number;
}

export const rawCss: CssScale = {
  css: 'none',
  describe: (_prop, value) => value,
  current: () => null,
  onScale: () => true,
  step: (prop, value, steps) => {
    const next = value + steps;
    return prop.startsWith('margin') ? next : Math.max(0, next);
  },
};

/** The scale for a detected project. */
export function scaleFor(project: ProjectInfo): CssScale {
  if (project.css === 'tailwind') return tailwindScale(project.tailwind ?? { version: 4 });
  if (project.css === 'bootstrap') return bootstrapScale;
  return rawCss;
}

// ── Shared helpers ───────────────────────────────────────────────────────────

type Kind = 'spacing' | 'margin' | 'gap' | 'font-size' | 'line-height' | 'font-weight' | 'radius' | 'other';

function kindOf(prop: StyleProp): Kind {
  if (prop.startsWith('padding') || prop === 'width' || prop === 'height') return 'spacing';
  if (prop.startsWith('margin')) return 'margin';
  if (prop === 'border-radius') return 'radius';
  if (prop === 'gap' || prop === 'font-size' || prop === 'line-height' || prop === 'font-weight') return prop;
  return 'other';
}

/** A property whose values are a fixed set of names, each with its own class. */
type Keywords = Partial<Record<StyleProp, Record<string, string>>>;

/** The classes on an element that set a keyword property. */
const keywordClasses = (table: Keywords, prop: StyleProp) => Object.values(table[prop] ?? {});

/** `16px` → 16; anything that isn't a plain px length (`normal`, `auto`, `1.5`) → null. */
export function px(value: string): number | null {
  const m = /^(-?\d*\.?\d+)px$/.exec(value.trim());
  return m ? Number(m[1]) : null;
}

const fmt = (n: number) => String(Math.round(n * 1000) / 1000);
const near = (a: number, b: number) => Math.abs(a - b) < 0.01;

/**
 * Step along a sorted list of px values: from a value on the list move `steps`
 * entries; from a value between entries the first step lands on the
 * neighbour in that direction. Clamped to the ends.
 */
export function stepOnScale(list: number[], value: number, steps: number): number {
  if (!list.length || steps === 0) return value + steps;
  const exact = list.findIndex((v) => near(v, value));
  let i: number;
  if (exact >= 0) i = exact + steps;
  else if (steps > 0) {
    const above = list.findIndex((v) => v > value);
    // Already past the top: stepping up must never make the value smaller.
    if (above < 0) return value;
    i = above + steps - 1;
  } else {
    const below = list.findLastIndex((v) => v < value);
    if (below < 0) return value;
    i = below + steps + 1;
  }
  return list[Math.max(0, Math.min(list.length - 1, i))];
}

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

// ── Tailwind ─────────────────────────────────────────────────────────────────

/** Spacing keys of the default scale (v3's whole scale; v4 accepts any multiple of 0.25 but steps through these). */
const SPACING_KEYS = [
  0, 0.5, 1, 1.5, 2, 2.5, 3, 3.5, 4, 5, 6, 7, 8, 9, 10, 11, 12, 14, 16, 20, 24, 28, 32, 36, 40, 44, 48, 52, 56, 60, 64,
  72, 80, 96,
];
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
const WEIGHTS: Record<string, string> = {
  '100': 'thin',
  '200': 'extralight',
  '300': 'light',
  '400': 'normal',
  '500': 'medium',
  '600': 'semibold',
  '700': 'bold',
  '800': 'extrabold',
  '900': 'black',
};
const BREAKPOINTS: Record<string, number> = { sm: 640, md: 768, lg: 1024, xl: 1280, '2xl': 1536 };
/** v3's fixed `leading-3…10`, in rem steps of 0.25 (4px). */
const V3_LEADING = [3, 4, 5, 6, 7, 8, 9, 10];

/** Tailwind 3's and 4's named radii, in px. They disagree on `sm` and which has `xs`. */
const RADII_V3: Record<string, number> = { none: 0, sm: 2, md: 6, lg: 8, xl: 12, '2xl': 16, '3xl': 24 };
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

const TW_KEYWORDS: Keywords = {
  overflow: { hidden: 'overflow-hidden', visible: 'overflow-visible' },
  visibility: { visible: 'visible', hidden: 'invisible' },
  display: {
    block: 'block',
    'inline-block': 'inline-block',
    inline: 'inline',
    flex: 'flex',
    'inline-flex': 'inline-flex',
    grid: 'grid',
  },
  'flex-direction': {
    row: 'flex-row',
    column: 'flex-col',
    'row-reverse': 'flex-row-reverse',
    'column-reverse': 'flex-col-reverse',
  },
  'align-items': {
    'flex-start': 'items-start',
    center: 'items-center',
    'flex-end': 'items-end',
    stretch: 'items-stretch',
    baseline: 'items-baseline',
  },
  'justify-content': {
    'flex-start': 'justify-start',
    center: 'justify-center',
    'flex-end': 'justify-end',
    'space-between': 'justify-between',
    'space-around': 'justify-around',
    'space-evenly': 'justify-evenly',
  },
  'text-align': { left: 'text-left', center: 'text-center', right: 'text-right', justify: 'text-justify' },
};

/** `bg-*` and `text-*` that aren't colours. */
const NOT_A_COLOR =
  /^(cover|contain|center|fixed|local|scroll|repeat|no-repeat|gradient|clip|origin|none|auto|top|bottom|left|right|blend|wrap|nowrap|balance|pretty|ellipsis|justify|start|end)/;

/** The utility prefix a prop writes to, then the broader ones that also set it (`pt` ← `py` ← `p`). */
const TW_PREFIXES: Record<StyleProp, string[]> = {
  width: ['w', 'size'],
  height: ['h', 'size'],
  opacity: ['opacity'],
  'border-radius': ['rounded'],
  'background-color': ['bg'],
  color: ['text'],
  overflow: [],
  visibility: [],
  display: [],
  'flex-direction': [],
  'align-items': [],
  'justify-content': [],
  'text-align': [],
  'padding-top': ['pt', 'py', 'p'],
  'padding-right': ['pr', 'pe', 'px', 'p'],
  'padding-bottom': ['pb', 'py', 'p'],
  'padding-left': ['pl', 'ps', 'px', 'p'],
  'margin-top': ['mt', 'my', 'm'],
  'margin-right': ['mr', 'me', 'mx', 'm'],
  'margin-bottom': ['mb', 'my', 'm'],
  'margin-left': ['ml', 'ms', 'mx', 'm'],
  gap: ['gap'],
  'font-size': ['text'],
  'line-height': ['leading'],
  'font-weight': ['font'],
};

export function tailwindScale(theme: TailwindTheme): CssScale {
  const unit = theme.spacing ?? 4;
  const sizes = { ...TEXT_SIZES, ...theme.text };
  const breakpoints = { ...BREAKPOINTS, ...theme.breakpoints };
  const v4 = theme.version === 4;
  const spacingList = [...new Set([...SPACING_KEYS.map((k) => k * unit), ...(v4 ? [] : [1])])].sort((a, b) => a - b);
  const sizeList = [...new Set(Object.values(sizes))].sort((a, b) => a - b);
  const leadingList = (v4 ? [2, 3, 4, 5, 6, 7, 8, 9, 10, 11, 12, 14, 16] : V3_LEADING).map((k) => k * (v4 ? unit : 4));
  const radii = v4 ? RADII_V4 : RADII_V3;
  const radiusList = [...new Set(Object.values(radii))].sort((a, b) => a - b);

  /** The class for a value without its variant, or an arbitrary-value class. `onScale` false for the latter. */
  const classFor = (prop: StyleProp, value: string): { cls: string; on: boolean } => {
    const kind = kindOf(prop);
    const prefix = TW_PREFIXES[prop][0];
    const keywords = TW_KEYWORDS[prop];
    if (keywords) {
      const cls = keywords[value.trim()];
      return cls ? { cls, on: true } : { cls: `[${prop}:${value.trim().replace(/\s+/g, '_')}]`, on: false };
    }
    if (prop === 'opacity') {
      const percent = Number(value) * 100;
      const ok = Number.isInteger(Math.round(percent * 1000) / 1000) && Math.round(percent) % 5 === 0;
      return ok ? { cls: `opacity-${fmt(percent)}`, on: true } : { cls: `opacity-[${value.trim()}]`, on: false };
    }
    if (prop === 'color' || prop === 'background-color') {
      // The project's palette may well have it under a name, which Claude can find in its context; this can't.
      return { cls: `${prefix}-[${rgbToHex(value) ?? value.trim().replace(/\s+/g, '_')}]`, on: false };
    }
    if (kind === 'radius') {
      const n = px(value);
      const name = n === null ? undefined : Object.keys(radii).find((k) => near(radii[k], n));
      return name ? { cls: `rounded-${name}`, on: true } : { cls: `rounded-[${value.trim()}]`, on: false };
    }
    if (kind === 'font-weight') {
      const name = WEIGHTS[value.trim()];
      return name ? { cls: `font-${name}`, on: true } : { cls: `font-[${value.trim()}]`, on: false };
    }
    const n = px(value);
    if (n === null) return { cls: `${prefix}-[${value.trim().replace(/\s+/g, '_')}]`, on: false };
    if (kind === 'font-size') {
      const name = Object.keys(sizes).find((k) => near(sizes[k], n));
      return name ? { cls: `text-${name}`, on: true } : { cls: `text-[${fmt(n)}px]`, on: false };
    }
    if (kind === 'line-height') {
      const step = v4 ? unit : 4;
      const k = n / step;
      const ok = Number.isInteger(Math.round(k * 1000) / 1000) && (v4 || V3_LEADING.includes(k));
      return ok ? { cls: `leading-${fmt(k)}`, on: true } : { cls: `leading-[${fmt(n)}px]`, on: false };
    }
    // Spacing, margin, gap: n units of the spacing scale; margins may be negative.
    const sign = n < 0 ? '-' : '';
    const abs = Math.abs(n);
    if (!v4 && near(abs, 1)) return { cls: `${sign}${prefix}-px`, on: true };
    const k = abs / unit;
    const quarter = Math.round(k * 4) / 4;
    const ok = near(k, quarter) && (v4 || SPACING_KEYS.includes(quarter));
    return ok
      ? { cls: `${sign}${prefix}-${fmt(quarter)}`, on: true }
      : { cls: `${sign}${prefix}-[${fmt(abs)}px]`, on: false };
  };

  /** `md:max-xl:` for a device range, using the project's breakpoints where they line up. */
  const variant = (scope: Scope | null): string => {
    if (!scope) return '';
    const min = /min-width:\s*([\d.]+)px/.exec(scope.media);
    const max = /max-width:\s*([\d.]+)px/.exec(scope.media);
    let out = '';
    if (min) {
      const w = Number(min[1]);
      const name = Object.keys(breakpoints).find((k) => near(breakpoints[k], w));
      out += name ? `${name}:` : `min-[${fmt(w)}px]:`;
    }
    if (max) {
      // Device ranges end just under the next width (767.98px): the breakpoint is the next whole px.
      const w = Math.ceil(Number(max[1]));
      const name = Object.keys(breakpoints).find((k) => near(breakpoints[k], w));
      out += name ? `max-${name}:` : `max-[${fmt(w)}px]:`;
    }
    return out;
  };

  /** Whether a class base (no variant) sets `prop` through one of its prefixes. */
  const sets = (prop: StyleProp, base: string): boolean => {
    const kind = kindOf(prop);
    for (const prefix of TW_PREFIXES[prop]) {
      const m = new RegExp(`^-?${prefix}-(.+)$`).exec(base);
      if (!m) continue;
      const v = m[1];
      if (kind === 'font-size') return v in sizes || /^\[[\d.]+(px|rem|em)\]$/.test(v);
      if (kind === 'font-weight') return Object.values(WEIGHTS).includes(v) || /^\[\d+\]$/.test(v);
      if (kind === 'radius') return v in radii || v === 'full' || v.startsWith('[');
      if (prop === 'background-color') return !NOT_A_COLOR.test(v);
      if (prop === 'color') return !(v in sizes) && !NOT_A_COLOR.test(v) && !/^\[[\d.]+(px|rem|em)\]$/.test(v);
      return true;
    }
    return false;
  };

  return {
    css: 'tailwind',
    describe: (prop, value, scope) => variant(scope) + classFor(prop, value).cls,
    current: (prop, classes, scope) => {
      const want = variant(scope);
      const named = keywordClasses(TW_KEYWORDS, prop);
      if (named.length) {
        const hit = tokens(classes).find((t) => t.variant === want && named.includes(t.base));
        return hit ? hit.variant + hit.base : null;
      }
      // Narrowest first: `pt-2` beats `py-4` beats `p-6` for padding-top.
      for (const prefix of TW_PREFIXES[prop]) {
        const hit = tokens(classes).find(
          (t) => t.variant === want && new RegExp(`^-?${prefix}-`).test(t.base) && sets(prop, t.base),
        );
        if (hit) return hit.variant + hit.base;
      }
      return null;
    },
    onScale: (prop, value) => classFor(prop, value).on,
    step: (prop, value, steps) => {
      switch (kindOf(prop)) {
        case 'font-size':
          return stepOnScale(sizeList, value, steps);
        case 'line-height':
          return stepOnScale(leadingList, value, steps);
        case 'radius':
          return stepOnScale(radiusList, value, steps);
        case 'margin':
          return stepOnScale(
            [
              ...spacingList
                .filter((v) => v > 0)
                .map((v) => -v)
                .reverse(),
              ...spacingList,
            ],
            value,
            steps,
          );
        default:
          return stepOnScale(spacingList, value, steps);
      }
    },
  };
}

// ── Bootstrap ────────────────────────────────────────────────────────────────

/** Bootstrap 5's default spacers, 0–5, in px. */
const BS_SPACERS = [0, 4, 8, 16, 24, 48];
/** `fs-1…6` at full size (≥1200px wide). */
const BS_FONT_SIZES: Record<string, number> = { '1': 40, '2': 32, '3': 28, '4': 24, '5': 20, '6': 16 };
const BS_WEIGHTS: Record<string, string> = {
  '300': 'light',
  '400': 'normal',
  '500': 'medium',
  '600': 'semibold',
  '700': 'bold',
};
const BS_KEYWORDS: Keywords = {
  overflow: { hidden: 'overflow-hidden', visible: 'overflow-visible' },
  visibility: { visible: 'visible', hidden: 'invisible' },
  display: {
    block: 'd-block',
    'inline-block': 'd-inline-block',
    inline: 'd-inline',
    flex: 'd-flex',
    'inline-flex': 'd-inline-flex',
    grid: 'd-grid',
  },
  'flex-direction': {
    row: 'flex-row',
    column: 'flex-column',
    'row-reverse': 'flex-row-reverse',
    'column-reverse': 'flex-column-reverse',
  },
  'align-items': {
    'flex-start': 'align-items-start',
    center: 'align-items-center',
    'flex-end': 'align-items-end',
    stretch: 'align-items-stretch',
    baseline: 'align-items-baseline',
  },
  'justify-content': {
    'flex-start': 'justify-content-start',
    center: 'justify-content-center',
    'flex-end': 'justify-content-end',
    'space-between': 'justify-content-between',
    'space-around': 'justify-content-around',
    'space-evenly': 'justify-content-evenly',
  },
  'text-align': { left: 'text-start', center: 'text-center', right: 'text-end' },
  opacity: { '0': 'opacity-0', '0.25': 'opacity-25', '0.5': 'opacity-50', '0.75': 'opacity-75', '1': 'opacity-100' },
};
/** Bootstrap has no utility for these at any useful precision, so they're raw CSS rather than off some scale. */
const BS_RAW: StyleProp[] = ['line-height', 'width', 'height', 'color', 'background-color', 'border-radius'];

const BS_PREFIXES: Partial<Record<StyleProp, string[]>> = {
  'padding-top': ['pt', 'py', 'p'],
  'padding-right': ['pe', 'px', 'p'],
  'padding-bottom': ['pb', 'py', 'p'],
  'padding-left': ['ps', 'px', 'p'],
  'margin-top': ['mt', 'my', 'm'],
  'margin-right': ['me', 'mx', 'm'],
  'margin-bottom': ['mb', 'my', 'm'],
  'margin-left': ['ms', 'mx', 'm'],
  gap: ['gap'],
  'font-size': ['fs'],
  'font-weight': ['fw'],
};

/**
 * Bootstrap's utilities only go up from a breakpoint (`pt-md-4`), so a change
 * limited to one device's range can't be a class: those stay raw CSS. Line
 * height (`lh-*`) is relative to the font size, so it stays raw too.
 */
export const bootstrapScale: CssScale = {
  css: 'bootstrap',
  describe: (prop, value, scope) => (scope ? value : (bsClass(prop, value) ?? value)),
  current: (prop, classes, scope) => {
    if (scope) return null;
    const named = keywordClasses(BS_KEYWORDS, prop);
    if (named.length) return classes.split(/\s+/).find((c) => named.includes(c)) ?? null;
    const prefixes = BS_PREFIXES[prop] ?? [];
    for (const prefix of prefixes) {
      const hit = classes
        .split(/\s+/)
        .find((c) =>
          new RegExp(`^${prefix}-(${prefix === 'fw' ? Object.values(BS_WEIGHTS).join('|') : '[0-6]|auto'})$`).test(c),
        );
      if (hit) return hit;
    }
    return null;
  },
  onScale: (prop, value) => BS_RAW.includes(prop) || bsClass(prop, value) !== null,
  step: (prop, value, steps) => {
    const kind = kindOf(prop);
    if (kind === 'font-size')
      return stepOnScale(
        Object.values(BS_FONT_SIZES).sort((a, b) => a - b),
        value,
        steps,
      );
    // Margins too: Bootstrap 5 has no negative margin utilities by default, so they stop at 0.
    if (kind === 'spacing' || kind === 'gap' || kind === 'margin') return stepOnScale(BS_SPACERS, value, steps);
    return rawCss.step(prop, value, steps);
  },
};

function bsClass(prop: StyleProp, value: string): string | null {
  const keywords = BS_KEYWORDS[prop];
  if (keywords) return keywords[value.trim()] ?? null;
  const prefix = BS_PREFIXES[prop]?.[0];
  if (!prefix) return null;
  if (prop === 'font-weight') {
    const name = BS_WEIGHTS[value.trim()];
    return name ? `fw-${name}` : null;
  }
  const n = px(value);
  if (n === null) return null;
  if (prop === 'font-size') {
    const key = Object.keys(BS_FONT_SIZES).find((k) => near(BS_FONT_SIZES[k], n));
    return key ? `fs-${key}` : null;
  }
  // Negative margins aren't in Bootstrap 5's default build.
  const i = BS_SPACERS.findIndex((v) => near(v, n));
  return i >= 0 ? `${prefix}-${i}` : null;
}
