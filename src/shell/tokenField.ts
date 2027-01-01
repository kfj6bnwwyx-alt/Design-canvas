// What a field of the Design panel says and takes about design tokens (SPEC.md, "Tokens on an element"): plain
// functions, so the controls only compose them.

import { typedToken } from '../shared/tokens.ts';

/** The token a person typed into a field, when it is one of the page's: `--card-pad` or `var(--card-pad)`. */
export function typedChoice(draft: string, names: readonly string[]): string | null {
  const name = typedToken(draft);
  return name !== null && names.includes(name) ? name : null;
}

/**
 * What a typed entry says of tokens: nothing (`undefined`) when it is no token's name, so it is read as a value;
 * `null` when it names a token the page doesn't have; else the token's name.
 */
export function tokenEntry(draft: string, names: readonly string[]): string | null | undefined {
  if (typedToken(draft) === null) return undefined;
  return typedChoice(draft, names);
}

/** How a field says where its value comes from. */
export const fromToken = (name: string): string => `from ${name}`;

/** A field's tooltip: the property and its value, and the token the value comes from when it has one. */
export const tokenTitle = (prop: string, value: string, token: string | undefined): string =>
  token ? `${prop}: ${value}, ${fromToken(token)}` : `${prop}: ${value}`;

/** The short warning for a value that takes a token's place: the edits list's. */
export const replacesLabel = (names: string): string => `Replaces the token${names.includes(', ') ? 's' : ''} ${names}`;

/** The field's warning for it: sent as it is typed, never blocked. */
export const replacesToken = (name: string): string =>
  `${replacesLabel(name)}: sent as a plain value. Choose a token to keep using one.`;

/** The Text group's title where the type comes from one token, as `font: var(--font-body)` does. */
export const fontTitle = (name: string): string =>
  `The type comes from ${name}, as a whole font. A size, line height or weight can't be written into it: changing one sends a plain value that replaces part of the token.`;

/** The fields of the whole `font` shorthand a token can stand for. */
const FONT_FIELDS = new Set(['font-size', 'line-height', 'font-weight']);

/** The warning on a field of a type that is one whole `font` token, once it has been changed; nothing for any other field. */
export function partOfFont(prop: string, changed: boolean, token: string | undefined): string | undefined {
  if (!token || !changed || !FONT_FIELDS.has(prop)) return undefined;
  return `Replaces part of the token ${token}: it sets the whole font. Sent as a plain value; edit the token to change them together.`;
}

/** The line over an element's fields where its page has stylesheets no script may read; null when it has none. */
export function unreadFields(hosts: readonly string[]): string | null {
  if (!hosts.length) return null;
  const what = hosts.length === 1 ? 'a stylesheet from' : 'stylesheets from';
  return `Can’t read ${what} ${hosts.join(', ')}, so a field may not name the token its value comes from. The Tokens panel says how to let it be read.`;
}
