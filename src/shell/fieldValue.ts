// A number field's value keeps its unit: `border-radius: 50%` isn't 50px.

export interface FieldValue {
  n: number;
  /** `px`, `%`, or '' for a bare number. */
  unit: string;
}

const NUMBER_WITH_UNIT = /^(-?\d*\.?\d+(?:e[+-]?\d+)?)([a-z%]*)$/i;
/** What can be typed after a number. */
const TYPED_UNITS = /^(px|%|rem|em|vw|vh|dvw|dvh|svw|svh|lvw|lvh|ch|ex)$/;

const round = (n: number) => Math.round(n * 100) / 100;

/** One number and its unit, or null for a keyword or a shorthand (`auto`, `8px 4px`). */
export function parseField(value: string): FieldValue | null {
  const m = NUMBER_WITH_UNIT.exec(value.trim());
  return m ? { n: round(Number(m[1])), unit: m[2] } : null;
}

/** The number a keyword or shorthand starts stepping from: `8px 4px` from 8, else `fallback`. */
export function stepStart(value: string, fallback: number): number {
  const n = Number.parseFloat(value);
  return Number.isFinite(n) ? round(n) : fallback;
}

/** How a value reads in its field: bare in the field's own unit, otherwise with its unit. */
export const showField = ({ n, unit }: FieldValue, fieldUnit: string) =>
  unit === fieldUnit ? String(n) : `${n}${unit}`;

/**
 * What a typed entry means as CSS: a bare number takes `unit`, a number with a
 * unit keeps it. Null for anything else, which the field ignores.
 */
export function typedValue(draft: string, unit: string): string | null {
  const typed = parseField(draft);
  if (!typed) return null;
  if (!typed.unit) return `${typed.n}${unit}`;
  return TYPED_UNITS.test(typed.unit.toLowerCase()) ? `${typed.n}${typed.unit.toLowerCase()}` : null;
}

/** One unit at a time, never below zero: for a percent, which no scale runs through. */
export const stepPlain = (value: number, steps: number) => Math.max(0, value + steps);

/** A value so big it has a name instead: a corner radius of `9999px` or more is `full`, whatever a browser reports for it. */
export interface Named {
  at: number;
  word: string;
}

/** The word a value reads as, when it's a number of the field's own unit at or past where the word begins. */
export function wordFor({ n, unit }: FieldValue, fieldUnit: string, named?: Named): string | null {
  return named && unit === fieldUnit && n >= named.at ? named.word : null;
}

/** Where stepping starts: no further than where the word begins, so stepping down from `full` leaves it. */
export const stepStartNamed = (value: string, fallback: number, named?: Named) => {
  const n = stepStart(value, fallback);
  return named ? Math.min(n, named.at) : n;
};

/** What typing the word means: where it begins, so `full` is a radius of `9999px`. */
export function typedWord(draft: string, named?: Named): number | null {
  return named && draft.trim().toLowerCase() === named.word ? named.at : null;
}
