// Which declaration of a token a screen shows (SPEC.md, "Tokens"): the base one on the root, or the one of a theme whose
// selector the page's root matches now (`.dark`). Plain functions over what a screen reports.

import type { LiveToken, ThemeDeclaration } from '../shared/tokens.ts';

/** The theme declaration in force for a token a screen reported: the last that applies, or undefined where the base declaration is. */
export const themeInForce = (t: LiveToken | undefined): ThemeDeclaration | undefined =>
  t?.themes?.filter((theme) => theme.applies).at(-1);

/** The selector of the theme in force for a token, or undefined for the base declaration. */
export const scopeOf = (t: LiveToken | undefined): string | undefined => themeInForce(t)?.selector;

/** The selectors of the themes that declare the token too but are not in force now. */
export const alsoIn = (t: LiveToken | undefined): string[] =>
  t?.themes?.filter((theme) => !theme.applies).map((theme) => theme.selector) ?? [];

/** The text of the declaration in force: the theme's, else the base one (the value itself where the page's text is the value). */
export const declaredInForce = (t: LiveToken): string => themeInForce(t)?.declared ?? t.declared ?? t.value;
