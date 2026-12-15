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
export const replacesLabel = (name: string): string => `Replaces the token ${name}`;

/** The field's warning for it: sent as it is typed, never blocked. */
export const replacesToken = (name: string): string =>
  `${replacesLabel(name)}: sent as a plain value. Choose a token to keep using one.`;
