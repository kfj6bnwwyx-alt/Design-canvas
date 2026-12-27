// A design token as a Tailwind class: the name the theme gives it where the scale knows the token (`--color-brand` is
// `bg-brand`), else the arbitrary form for a variable (`bg-(--surface)` in Tailwind 4, `bg-[var(--surface)]` in 3).

import type { StyleProp } from '../shared/protocol.ts';
import { PROPS } from './styleProps.ts';

/** What of a project's Tailwind this reads: Tailwind 4's theme variables are tokens the scale knows by name. */
interface Theme {
  v4: boolean;
  colors: Set<string>;
  /** v4's `--spacing-*` names the theme declares, whatever their values. */
  spacingTokens: Set<string>;
  /** v4's `--leading-*` names. */
  leadings: Set<string>;
  radii: Record<string, number>;
  /** v4's named `--spacing-*` steps. */
  keys: Record<string, number>;
  sizes: Record<string, number>;
  /** v4's `--shadow-*` names. */
  shadowTokens: Set<string>;
}

/** The part of a token's name after a theme namespace (`--color-brand` → `brand`), or null for any other token. */
const inNamespace = (name: string, namespace: string): string | null =>
  name.startsWith(`--${namespace}-`) ? name.slice(namespace.length + 3) : null;

const SPACING_KINDS = new Set(['spacing', 'margin', 'gap', 'size']);

/** A class part: letters, digits and single hyphens, which is what a theme name must be to be written after a prefix. */
const CLASS_PART = /^[A-Za-z0-9]+(?:-[A-Za-z0-9]+)*$/;

/** Whether the theme gives this `--spacing-*` name a class: declared (any value, or a plain length) and writable. */
const isSpacingName = (tw: Theme, name: string): boolean =>
  CLASS_PART.test(name) && (tw.spacingTokens.has(name) || Object.hasOwn(tw.keys, name));

/** The class for a token the theme names, or null. Only Tailwind 4 declares its theme as variables a page can use. */
function themed(tw: Theme, prop: StyleProp, name: string): string | null {
  if (!tw.v4) return null;
  const { kind, tw: prefixes } = PROPS[prop];
  const prefix = prefixes[0];
  const color = inNamespace(name, 'color');
  const radius = inNamespace(name, 'radius');
  const text = inNamespace(name, 'text');
  if (kind === 'color' && color !== null && tw.colors.has(color)) return `${prefix}-${color}`;
  if (kind === 'radius' && radius && Object.hasOwn(tw.radii, radius)) return `${prefix}-${radius}`;
  const spacing = inNamespace(name, 'spacing');
  if (SPACING_KINDS.has(kind) && spacing && isSpacingName(tw, spacing)) return `${prefix}-${spacing}`;
  const leading = inNamespace(name, 'leading');
  if (kind === 'line-height' && leading && tw.leadings.has(leading)) return `${prefix}-${leading}`;
  const shadow = inNamespace(name, 'shadow');
  if (kind === 'shadow' && shadow && tw.shadowTokens.has(shadow)) return `${prefix}-${shadow}`;
  if (kind === 'font-size' && text && Object.hasOwn(tw.sizes, text)) return `${prefix}-${text}`;
  return null;
}

/** Where a prefix has two uses (`text-` for colour and size, `font-` for weight and family), the type that says which. */
function hint(prop: StyleProp, v4: boolean): string {
  const { kind } = PROPS[prop];
  if (kind === 'font-size' || kind === 'border-width') return 'length:';
  if (kind === 'font-weight') return v4 ? 'weight:' : 'number:';
  return kind === 'color' && (prop === 'color' || prop === 'border-color') && !v4 ? 'color:' : '';
}

/** A token's name inside an arbitrary value: Tailwind reads an underscore there as a space unless it is escaped. */
export const escapedName = (name: string): string => name.replaceAll('_', '\\_');

/**
 * The class for a token's `var(--name)` on this prop: the theme's own name, else the arbitrary form. Null for a
 * property with no utility (a keyword like `display`), which the caller writes as an arbitrary property.
 */
export function tokenClass(tw: Theme, prop: StyleProp, name: string): string | null {
  const prefix = PROPS[prop].tw[0];
  if (!prefix) return null;
  const named = themed(tw, prop, name);
  if (named) return named;
  const type = hint(prop, tw.v4);
  const written = escapedName(name);
  return tw.v4 ? `${prefix}-(${type}${written})` : `${prefix}-[${type}var(${written})]`;
}

/** `calc(var(--spacing-gutter) * -1)`: the negative of a token, which is how a margin is made to pull in. */
const NEGATED = /^calc\(\s*var\((--[\w-]+)\)\s*\*\s*-1\s*\)$/;

/** The class for a margin that is a theme spacing token negated (`-mt-gutter`), or null. */
export function negativeTokenClass(tw: Theme, prop: StyleProp, value: string): string | null {
  const name = NEGATED.exec(value.trim())?.[1];
  if (!name || PROPS[prop].kind !== 'margin') return null;
  const named = themed(tw, prop, name);
  return named ? `-${named}` : null;
}
