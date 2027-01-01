// What tells a walk of the page's rules that it still holds (usedTokens.ts, radiusMedia.ts).

/** How long a walk is kept: a rule changed in place (no new sheet, no rule added) is seen once it has passed. */
export const KEEP_MS = 1000;

const sheetIds = new WeakMap<CSSStyleSheet, number>();
let nextSheet = 0;

/** A sheet as it is now: which one it is, and how many rules it has. */
export function sheetKey(sheet: CSSStyleSheet): string {
  const id = sheetIds.get(sheet) ?? ++nextSheet;
  sheetIds.set(sheet, id);
  try {
    return `${id}:${sheet.cssRules.length}`;
  } catch {
    return `${id}:?`;
  }
}
