// A design token as a Tailwind class: the name the theme gives it where the scale knows the token (`--color-brand` is
// `bg-brand`), else the arbitrary form for a variable (`bg-(--surface)` in Tailwind 4, `bg-[var(--surface)]` in 3).

import type { StyleProp } from '../shared/protocol.ts';
import { PROPS } from './styleProps.ts';

/** What of a project's Tailwind this reads: Tailwind 4's theme variables are tokens the scale knows by name. */
interface Theme {
  v4: boolean;
  colors: Set<string>;
  /** v4's `--leading-*` names. */
  leadings: Set<string>;
  radii: Record<string, number>;
  /** v4's named `--spacing-*` steps. */
  keys: Record<string, number>;
  sizes: Record<string, number>;
}

/** The part of a token's name after a theme namespace (`--color-brand` → `brand`), or null for any other token. */
const inNamespace = (name: string, namespace: string): string | null =>
  name.startsWith(`--${namespace}-`) ? name.slice(namespace.length + 3) : null;

const SPACING_KINDS = new Set(['spacing', 'margin', 'gap', 'size']);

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
  if (SPACING_KINDS.has(kind) && spacing && Object.hasOwn(tw.keys, spacing)) return `${prefix}-${spacing}`;
  const leading = inNamespace(name, 'leading');
  if (kind === 'line-height' && leading && tw.leadings.has(leading)) return `${prefix}-${leading}`;
  if (kind === 'font-size' && text && Object.hasOwn(tw.sizes, text)) return `${prefix}-${text}`;
  return null;
}

/** Where a prefix has two uses (`text-` for colour and size, `font-` for weight and family), the type that says which. */
function hint(prop: StyleProp, v4: boolean): string {
  const { kind } = PROPS[prop];
  if (kind === 'font-size') return 'length:';
  if (kind === 'font-weight') return v4 ? 'weight:' : 'number:';
  return kind === 'color' && prop === 'color' && !v4 ? 'color:' : '';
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
