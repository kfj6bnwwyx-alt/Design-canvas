/** `s` cut to at most `n` characters, the last one an ellipsis when something was left out. */
export const clip = (s: string, n: number): string => (s.length > n ? `${s.slice(0, n - 1)}…` : s);

/** The most characters of an element's text a snapshot carries. */
export const ELEMENT_TEXT_LIMIT = 120;

/** A count with its noun: `1 screen`, `3 screens`; `many` for a plural that isn't just an `s`. */
export const plural = (n: number, one: string, many = `${one}s`): string => `${n} ${n === 1 ? one : many}`;
