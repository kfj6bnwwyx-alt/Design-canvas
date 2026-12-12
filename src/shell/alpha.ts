// A colour's alpha as the panel types and steps it: a whole percent.

const TYPED = /^\s*(\d*\.?\d+)\s*%?\s*$/;

const clamp = (n: number) => Math.max(0, Math.min(100, n));

/** A typed percent (`50`, `50%`, `62.5`) as a whole percent from 0 to 100; null for anything else, which the field ignores. */
export function typedAlpha(draft: string): number | null {
  const m = TYPED.exec(draft);
  return m ? clamp(Math.round(Number(m[1]))) : null;
}

/** An arrow press: one percent, ten with Shift, kept from 0 to 100. */
export const stepAlpha = (percent: number, direction: 1 | -1, shift: boolean): number =>
  clamp(percent + direction * (shift ? 10 : 1));
