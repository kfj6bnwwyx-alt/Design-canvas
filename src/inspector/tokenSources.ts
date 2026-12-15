import { STYLE_PROPS, type StyleProp } from '../shared/protocol.ts';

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
};

/**
 * The declared properties that can set each style prop, its own first: where a rule says `background: var(--surface)`
 * the Fill is `--surface`. `font` is left out on purpose: a `var()` that is a whole font is no size, and a browser
 * would not confirm it as one.
 */
const SOURCES = new Map<StyleProp, readonly string[]>(
  STYLE_PROPS.map((prop) => [prop, [prop, ...(SHORTHANDS[prop] ?? [])]]),
);

export const sourcesOf = (prop: StyleProp): readonly string[] => SOURCES.get(prop) ?? [prop];
