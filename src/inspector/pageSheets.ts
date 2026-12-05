// A page's stylesheets as text, for a last-seen snapshot (pageSerialize.ts): read through the CSSOM, so rules a script
// added (CSS-in-JS often writes no text at all) are kept, and the addresses in them are made whole, since the snapshot
// is served from another origin and another path.

/** `url(...)` in CSS, quoted or not. A data URL with a `)` in it is left alone, as are the rest of them. */
const URL_IN_CSS = /url\(\s*(['"]?)([^'")]*)\1\s*\)/gi;

/** An address made whole against `base`, or as it was if it can't be. Data and blob addresses stay as they are. */
export function wholeUrl(url: string, base: string): string {
  const trimmed = url.trim();
  if (!trimmed || /^(data|blob|about):/i.test(trimmed) || trimmed.startsWith('#')) return url;
  try {
    return new URL(trimmed, base).href;
  } catch {
    return url;
  }
}

/** CSS with every `url()` in it made whole against `base`. */
export function wholeUrlsInCss(css: string, base: string): string {
  return css.replace(URL_IN_CSS, (match, _quote: string, url: string) => {
    const whole = wholeUrl(url, base);
    return whole === url ? match : `url("${whole.replace(/["\\\n]/g, (c) => `\\${c === '\n' ? 'a ' : c}`)}")`;
  });
}

/** A `</style` in a rule would close the element it's written into. */
const keptInStyle = (css: string) => css.replace(/<\/(style)/gi, '<\\/$1');

function rulesText(sheet: CSSStyleSheet, base: string, depth: number): string {
  const out: string[] = [];
  for (const rule of Array.from(sheet.cssRules)) {
    const imported = importedText(rule, base, depth);
    out.push(imported ?? rule.cssText);
  }
  return wholeUrlsInCss(out.join('\n'), sheet.href ?? base);
}

/** An `@import`'s rules in its place, if they can be read; `null` to keep the rule as it is. */
function importedText(rule: CSSRule, base: string, depth: number): string | null {
  if (depth > 4 || !('styleSheet' in rule) || !('media' in rule)) return null;
  const sheet = (rule as CSSImportRule).styleSheet;
  if (!sheet) return null;
  const text = sheetText(sheet, base, depth + 1);
  if (text === null) return null;
  const media = (rule as CSSImportRule).media.mediaText;
  return media && media !== 'all' ? `@media ${media} {\n${text}\n}` : text;
}

/**
 * A stylesheet's rules as text, ready to go between `<style>` tags, or null when it can't be read: another origin's,
 * without CORS, or one still loading.
 */
export function sheetText(sheet: CSSStyleSheet, base: string, depth = 0): string | null {
  try {
    return keptInStyle(rulesText(sheet, base, depth));
  } catch {
    return null;
  }
}

/** Constructed stylesheets adopted by a document or shadow root, each as a `<style>` element's markup. */
export function adoptedStyles(root: Document | ShadowRoot, base: string): string {
  const sheets = root.adoptedStyleSheets ?? [];
  return sheets
    .map((sheet) => sheetText(sheet, base))
    .filter((text): text is string => text !== null)
    .map((text) => `<style data-canvas-adopted>${text}</style>`)
    .join('');
}
