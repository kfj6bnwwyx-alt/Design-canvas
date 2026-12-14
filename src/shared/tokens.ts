// Design tokens as the canvas means them: a CSS custom property declared on the page's root, read from the live page.
// Changing a token's own value is not phase 6's use of tokens as values on an element (SPEC.md section 3, "Tokens").

/** A custom property's name: the `--`, then plain word characters, so it is safe in a rule and in a file. */
export const TOKEN_NAME = /^--[\w-]{1,100}$/;
/** The longest value a token carries, as a change's value is. */
export const MAX_TOKEN_VALUE = 500;
/** The most tokens one page reports. */
export const MAX_TOKENS = 500;
/** The most files one token is said to be declared in. */
export const MAX_DECLARED_IN = 10;

/** What a value may not hold: what ends the declaration, opens a rule or a comment, marks it important or fetches. */
const UNSAFE_VALUE = /[{};<>\\]|\/\*|!|url\s*\(|image-set|expression/i;

/** A value fit to put in a rule the canvas writes: text that stays one declaration and fetches nothing. */
export const isTokenValue = (v: unknown): v is string =>
  typeof v === 'string' && v.trim().length > 0 && v.length <= MAX_TOKEN_VALUE && !UNSAFE_VALUE.test(v);

/** A token as one page shows it now: its name and what the page computes it to. */
export interface LiveToken {
  name: string;
  value: string;
}

/** Where the canvas puts a token's edit in the list: one per token, whatever the page. */
export const tokenElementId = (name: string): string => `token:${name}`;

export const isTokenName = (v: unknown): v is string => typeof v === 'string' && TOKEN_NAME.test(v);
