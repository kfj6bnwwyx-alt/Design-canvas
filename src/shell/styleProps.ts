// One row per style property: everything the canvas knows about it. The scales,
// the panel and verification all read this, so a new value or class goes here
// and nowhere else. Numeric scales that depend on a project's theme (spacing
// keys, text sizes, radii) stay with the framework that defines them.

import type { StyleProp } from '../shared/protocol.ts';

/** What kind of value it holds, which decides how each framework names and steps it. */
export type Kind =
  | 'spacing'
  | 'margin'
  | 'gap'
  | 'size'
  | 'font-size'
  | 'line-height'
  | 'font-weight'
  | 'radius'
  | 'border-width'
  | 'shadow'
  | 'opacity'
  | 'color'
  | 'keyword';

/** How two computed values are compared: see `sameValue` in verify.ts. */
export type Compare = 'length' | 'number' | 'color' | 'shadow' | 'keyword';

/** A value with a name in CSS: its class per framework, and its name in the panel if the panel offers it. */
interface ValueRow {
  label?: string;
  tw?: string;
  bs?: string;
}

interface PropSpec {
  kind: Kind;
  /** The unit its field shows and types in when the value has none of its own. */
  unit: string;
  compare: Compare;
  /** How far one arrow press moves it with no scale to step on; 0: it isn't stepped. */
  rawStep: number;
  /** Tailwind's and Bootstrap's utility prefixes, narrowest first (`pt` ← `py` ← `p`). */
  tw: string[];
  bs: string[];
  /** Values with a class of their own, or a label in the panel. */
  values?: Record<string, ValueRow>;
  /** Other classes that set it but aren't one of its values (`overflow-x-hidden`). */
  alsoSetBy?: { tw?: RegExp; bs?: RegExp };
  /** Bootstrap has no utilities at any useful precision, so a raw value is expected, not off a scale. */
  bsRaw?: true;
  /** The usual spelling of a value, so `bold` and `700` are one value everywhere. */
  normal?: (value: string) => string;
}

const length = (kind: Kind, tw: string[], bs: string[], more: Partial<PropSpec> = {}): PropSpec => ({
  kind,
  unit: 'px',
  compare: 'length',
  rawStep: 1,
  tw,
  bs,
  ...more,
});

const keyword = (values: Record<string, ValueRow>, alsoSetBy?: RegExp): PropSpec => ({
  kind: 'keyword',
  unit: '',
  compare: 'keyword',
  rawStep: 0,
  tw: [],
  bs: [],
  values,
  alsoSetBy: alsoSetBy && { tw: alsoSetBy, bs: alsoSetBy },
});

const color = (tw: string): PropSpec => ({
  kind: 'color',
  unit: '',
  compare: 'color',
  rawStep: 0,
  tw: [tw],
  bs: [],
  bsRaw: true,
});

/** Width's and height's named values. Only the percentages Bootstrap has get its classes. */
const sizeValues = (axis: 'w' | 'h', viewport: string): Record<string, ValueRow> => ({
  auto: { tw: `${axis}-auto`, bs: `${axis}-auto` },
  '100%': { tw: `${axis}-full`, bs: `${axis}-100` },
  '75%': { tw: `${axis}-3/4`, bs: `${axis}-75` },
  '66.666667%': { tw: `${axis}-2/3` },
  '50%': { tw: `${axis}-1/2`, bs: `${axis}-50` },
  '33.333333%': { tw: `${axis}-1/3` },
  '25%': { tw: `${axis}-1/4`, bs: `${axis}-25` },
  'fit-content': { tw: `${axis}-fit` },
  'min-content': { tw: `${axis}-min` },
  'max-content': { tw: `${axis}-max` },
  [`100${viewport}`]: { tw: `${axis}-screen`, bs: `${viewport}-100` },
  [`100d${viewport}`]: { tw: `${axis}-d${viewport}` },
});

const WEIGHT_WORDS: Record<string, string> = { normal: '400', bold: '700' };

/** `50%` is `0.5`, which is what a browser reports. */
function normalOpacity(value: string): string {
  const m = /^([\d.]+)%$/.exec(value);
  return m ? String(Number(m[1]) / 100) : value;
}

export const PROPS: Record<StyleProp, PropSpec> = {
  'font-size': length('font-size', ['text'], ['fs']),
  'line-height': length('line-height', ['leading'], [], { bsRaw: true }),
  'font-weight': {
    kind: 'font-weight',
    unit: '',
    compare: 'number',
    rawStep: 0,
    tw: ['font'],
    bs: [],
    values: {
      '100': { label: '100', tw: 'font-thin' },
      '200': { label: '200', tw: 'font-extralight' },
      '300': { label: '300', tw: 'font-light', bs: 'fw-light' },
      '400': { label: '400', tw: 'font-normal', bs: 'fw-normal' },
      '500': { label: '500', tw: 'font-medium', bs: 'fw-medium' },
      '600': { label: '600', tw: 'font-semibold', bs: 'fw-semibold' },
      '700': { label: '700', tw: 'font-bold', bs: 'fw-bold' },
      '800': { label: '800', tw: 'font-extrabold' },
      '900': { label: '900', tw: 'font-black' },
    },
    alsoSetBy: { bs: /^fw-(lighter|bolder)$/ },
    normal: (value) => WEIGHT_WORDS[value] ?? value,
  },
  'padding-top': length('spacing', ['pt', 'py', 'p'], ['pt', 'py', 'p']),
  'padding-right': length('spacing', ['pr', 'pe', 'px', 'p'], ['pe', 'px', 'p']),
  'padding-bottom': length('spacing', ['pb', 'py', 'p'], ['pb', 'py', 'p']),
  'padding-left': length('spacing', ['pl', 'ps', 'px', 'p'], ['ps', 'px', 'p']),
  'margin-top': length('margin', ['mt', 'my', 'm'], ['mt', 'my', 'm']),
  'margin-right': length('margin', ['mr', 'me', 'mx', 'm'], ['me', 'mx', 'm']),
  'margin-bottom': length('margin', ['mb', 'my', 'm'], ['mb', 'my', 'm']),
  'margin-left': length('margin', ['ml', 'ms', 'mx', 'm'], ['ms', 'mx', 'm']),
  gap: length('gap', ['gap'], ['gap']),
  width: length('size', ['w', 'size'], [], { bsRaw: true, values: sizeValues('w', 'vw') }),
  height: length('size', ['h', 'size'], [], { bsRaw: true, values: sizeValues('h', 'vh') }),
  overflow: keyword(
    {
      auto: { tw: 'overflow-auto', bs: 'overflow-auto' },
      hidden: { tw: 'overflow-hidden', bs: 'overflow-hidden' },
      clip: { tw: 'overflow-clip' },
      visible: { tw: 'overflow-visible', bs: 'overflow-visible' },
      scroll: { tw: 'overflow-scroll', bs: 'overflow-scroll' },
    },
    /^overflow-[xy]-(auto|hidden|clip|visible|scroll)$/,
  ),
  display: keyword({
    block: { label: 'Block', tw: 'block', bs: 'd-block' },
    'inline-block': { label: 'Inline block', tw: 'inline-block', bs: 'd-inline-block' },
    inline: { label: 'Inline', tw: 'inline', bs: 'd-inline' },
    flex: { label: 'Flex', tw: 'flex', bs: 'd-flex' },
    'inline-flex': { label: 'Inline flex', tw: 'inline-flex', bs: 'd-inline-flex' },
    grid: { label: 'Grid', tw: 'grid', bs: 'd-grid' },
    'inline-grid': { label: 'Inline grid', tw: 'inline-grid', bs: 'd-inline-grid' },
    none: { tw: 'hidden', bs: 'd-none' },
    contents: { tw: 'contents' },
    'flow-root': { tw: 'flow-root' },
    table: { tw: 'table', bs: 'd-table' },
    'list-item': { tw: 'list-item' },
  }),
  'flex-direction': keyword({
    row: { label: 'Row', tw: 'flex-row', bs: 'flex-row' },
    column: { label: 'Column', tw: 'flex-col', bs: 'flex-column' },
    'row-reverse': { label: 'Row, reversed', tw: 'flex-row-reverse', bs: 'flex-row-reverse' },
    'column-reverse': { label: 'Column, reversed', tw: 'flex-col-reverse', bs: 'flex-column-reverse' },
  }),
  'align-items': keyword({
    normal: { label: 'Default' },
    'flex-start': { label: 'Start', tw: 'items-start', bs: 'align-items-start' },
    center: { label: 'Center', tw: 'items-center', bs: 'align-items-center' },
    'flex-end': { label: 'End', tw: 'items-end', bs: 'align-items-end' },
    stretch: { label: 'Stretch', tw: 'items-stretch', bs: 'align-items-stretch' },
    baseline: { label: 'Baseline', tw: 'items-baseline', bs: 'align-items-baseline' },
  }),
  'justify-content': keyword({
    normal: { label: 'Default', tw: 'justify-normal' },
    'flex-start': { label: 'Start', tw: 'justify-start', bs: 'justify-content-start' },
    center: { label: 'Center', tw: 'justify-center', bs: 'justify-content-center' },
    'flex-end': { label: 'End', tw: 'justify-end', bs: 'justify-content-end' },
    'space-between': { label: 'Space between', tw: 'justify-between', bs: 'justify-content-between' },
    'space-around': { label: 'Space around', tw: 'justify-around', bs: 'justify-content-around' },
    'space-evenly': { label: 'Space evenly', tw: 'justify-evenly', bs: 'justify-content-evenly' },
    stretch: { tw: 'justify-stretch' },
  }),
  'text-align': keyword({
    start: { label: 'Default', tw: 'text-start' },
    left: { label: 'Left', tw: 'text-left', bs: 'text-start' },
    center: { label: 'Center', tw: 'text-center', bs: 'text-center' },
    right: { label: 'Right', tw: 'text-right', bs: 'text-end' },
    justify: { label: 'Justify', tw: 'text-justify' },
    end: { tw: 'text-end' },
  }),
  color: color('text'),
  'background-color': color('bg'),
  opacity: {
    kind: 'opacity',
    // Its field works in percent, stepped as percent.
    unit: '',
    compare: 'number',
    rawStep: 5,
    tw: ['opacity'],
    bs: [],
    values: {
      '0': { bs: 'opacity-0' },
      '0.25': { bs: 'opacity-25' },
      '0.5': { bs: 'opacity-50' },
      '0.75': { bs: 'opacity-75' },
      '1': { bs: 'opacity-100' },
    },
    normal: normalOpacity,
  },
  'border-radius': length('radius', ['rounded'], [], { bsRaw: true, alsoSetBy: { tw: /^rounded$/ } }),
  // All four sides at once: a shorthand, which a browser reports as up to four values where the sides differ.
  'border-width': length('border-width', ['border'], []),
  // Set only along with a width, where the page has no style to show it by. Bootstrap's `border` sets it.
  'border-style': keyword({
    none: { tw: 'border-none' },
    solid: { tw: 'border-solid', bs: 'border' },
    dashed: { tw: 'border-dashed' },
    dotted: { tw: 'border-dotted' },
    double: { tw: 'border-double' },
    hidden: { tw: 'border-hidden' },
  }),
  'border-color': color('border'),
  'box-shadow': { kind: 'shadow', unit: '', compare: 'shadow', rawStep: 0, tw: ['shadow'], bs: ['shadow'] },
  visibility: keyword({
    visible: { tw: 'visible', bs: 'visible' },
    hidden: { tw: 'invisible', bs: 'invisible' },
    collapse: { tw: 'collapse' },
  }),
};

/** A value spelled the way the table and a browser spell it. */
export function normalValue(prop: StyleProp, value: string): string {
  const text = value.trim();
  return PROPS[prop].normal?.(text) ?? text;
}

/** CSS value → label, for the values the panel offers. */
export function optionsOf(prop: StyleProp): Record<string, string> {
  const rows = Object.entries(PROPS[prop].values ?? {});
  return Object.fromEntries(rows.flatMap(([css, row]) => (row.label ? [[css, row.label]] : [])));
}

/** The classes a framework has for a property's values. */
export function classesOf(prop: StyleProp, framework: 'tw' | 'bs'): string[] {
  return Object.values(PROPS[prop].values ?? {}).flatMap((row) => row[framework] ?? []);
}

/** Elements that take a width and height even when their `display` is inline. */
const REPLACED_TAGS = new Set([
  'img',
  'video',
  'canvas',
  'svg',
  'iframe',
  'object',
  'embed',
  'input',
  'select',
  'textarea',
  'button',
]);

/** Whether width and height do anything here: on an inline box, or one with no box at all, they don't. */
export function sizeApplies(el: { tag: string; display: string }): boolean {
  if (el.display === 'contents' || el.display === 'none') return false;
  return el.display !== 'inline' || REPLACED_TAGS.has(el.tag);
}
