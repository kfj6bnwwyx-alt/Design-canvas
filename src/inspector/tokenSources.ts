import { type NameProp, PAINT_PROPS, STYLE_PROPS, type StyleProp } from '../shared/protocol.ts';
import { splitParts } from '../shared/valueParts.ts';
import { fontParts } from './fontShorthand.ts';

/** The sides, for the shorthands that hold them. */
const SIDES = ['top', 'right', 'bottom', 'left'] as const;

/** The logical shorthand that sets a side, for a left-to-right page; a browser confirms it where it isn't. */
const LOGICAL: Record<(typeof SIDES)[number], string> = {
  top: 'block',
  bottom: 'block',
  left: 'inline',
  right: 'inline',
};

function sides(kind: 'padding' | 'margin'): [StyleProp, string[]][] {
  return SIDES.map((side) => [`${kind}-${side}` as StyleProp, [`${kind}-${LOGICAL[side]}`, kind]]);
}

/** Shorthands that set a prop along with others: a longhand reads as empty where its shorthand holds a `var()`. */
const SHORTHANDS: Partial<Record<StyleProp, string[]>> = {
  ...Object.fromEntries(sides('padding')),
  ...Object.fromEntries(sides('margin')),
  gap: ['row-gap', 'column-gap'],
  'background-color': ['background'],
  'border-width': ['border'],
  'border-style': ['border'],
  'border-color': ['border'],
  'font-size': ['font'],
  'line-height': ['font'],
  'font-weight': ['font'],
};

/**
 * The declared properties that can set each style prop, its own first: where a rule says `background: var(--surface)`
 * the Fill is `--surface`. A `font` shorthand gives its size, line height and weight the part that stands there, when that is one `var()`;
 * a `var()` that is the whole font names no longhand (`fontParts`, and `fontTokenOf` in usedTokens.ts).
 */
const SOURCES = new Map<NameProp, readonly string[]>(
  [...STYLE_PROPS, ...PAINT_PROPS].map((prop) => [prop, [prop, ...(SHORTHANDS[prop as StyleProp] ?? [])]]),
);

export const sourcesOf = (prop: NameProp): readonly string[] => SOURCES.get(prop) ?? [prop];

export { splitParts };

/** Which of the four values of a box shorthand (`top right bottom left`) a side takes, for 1 to 4 values; -1 for more. */
function boxIndex(count: number, side: number): number {
  if (count < 1 || count > 4) return -1;
  if (count === 1) return 0;
  if (count === 2) return side % 2;
  if (count === 3) return side === 3 ? 1 : side;
  return side;
}

const BOX = /^(padding|margin)-(top|right|bottom|left)$/;

/** The part of a box shorthand that lands in one side: `padding`'s 1 to 4 values, or `padding-block`'s and `-inline`'s 1 or 2. */
function boxPart(prop: string, source: string, parts: string[]): string[] {
  const [, kind, side] = BOX.exec(prop) ?? [];
  const at = SIDES.indexOf(side as (typeof SIDES)[number]);
  if (source === kind) return [parts[boxIndex(parts.length, at)]].filter(Boolean);
  if (parts.length > 2) return [];
  // `-block` holds top then bottom, `-inline` left then right: the second of two goes to bottom or right.
  return [parts[side === 'bottom' || side === 'right' ? parts.length - 1 : 0]];
}

/**
 * The declared texts of `source`'s value that land in `prop`, each to be tried as a token. A property that holds one
 * value (or `source` that is `prop` itself) is the whole value when that is one part. A box shorthand gives the part
 * its side takes (1 to 4 values); `gap` and `border-radius` hold more than one value in a shorthand that sets the prop
 * as one, so only a value repeated through is plain; `background` can hold a colour among other parts, so each part is
 * offered and the page says which one is the colour. Anything else with more than one part names nothing.
 */
export function partsFor(prop: NameProp, source: string, value: string): string[] {
  const text = value.trim();
  if (!text) return [];
  if (source === 'font') return fontPartFor(prop, text);
  const parts = splitParts(text);
  if (parts.length <= 1) return [text];
  if (BOX.test(prop) && source !== prop) return boxPart(prop, source, parts);
  if ((prop === 'gap' || prop === 'border-radius') && source === prop) {
    return parts.every((p) => p === parts[0]) ? [parts[0]] : [];
  }
  return source === 'background' || source === 'border' ? parts : [];
}

/** The `var()` of a `font` shorthand that lands in this prop, if it stands there as a whole part. */
function fontPartFor(prop: NameProp, text: string): string[] {
  const parts = fontParts(text);
  const part = { 'font-size': parts.size, 'line-height': parts.lineHeight, 'font-weight': parts.weight }[
    prop as 'font-size' | 'line-height' | 'font-weight'
  ];
  return part ? [part] : [];
}
