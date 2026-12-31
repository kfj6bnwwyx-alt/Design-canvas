// The addresses a stylesheet refers to: `url(...)` and `@import`. Read as text, not run: this finds them to name the
// files they need, and to point them at the copies beside the board.

/** More of a stylesheet than this isn't read for addresses: the copy is left as it was. */
export const MAX_CSS_READ = 1024 * 1024;

export interface CssRef {
  /** Where the address starts and ends in the text: just the address, not its quotes or `url(`. */
  start: number;
  end: number;
  value: string;
  kind: 'url' | 'import';
}

// A comment is matched so that what's in it isn't read. The three strings an address can be in are by `@import`
// (`"x"`, `'x'`, `url(x)`) and by `url(`. None can nest, and an address with no quotes has
// no bracket in it, so none runs on past where the next could start.
const TOKENS =
  /\/\*[\s\S]*?\*\/|(@import\s+)(?:url\(\s*)?(?:"([^"\\\n]*)"|'([^'\\\n]*)'|([^\s;)"']+))|\burl\(\s*(?:"([^"\\\n]*)"|'([^'\\\n]*)'|([^\s()"'\\]+))\s*\)/gi;

/**
 * The stylesheet up to a comment that never ends, which hides the rest of it anyway. Without this, text made of `/*`
 * over and over would have each one read to the end.
 */
function closed(css: string): string {
  const lastEnd = css.lastIndexOf('*/');
  const open = css.indexOf('/*', lastEnd < 0 ? 0 : lastEnd + 2);
  return open < 0 ? css : css.slice(0, open);
}

/** Every address in a stylesheet, in order, with where it is. An address with an escape in it isn't one. */
export function cssRefs(css: string): CssRef[] {
  if (css.length > MAX_CSS_READ) return [];
  const out: CssRef[] = [];
  for (const m of closed(css).matchAll(TOKENS)) {
    if (m[0].startsWith('/*')) continue;
    const isImport = m[1] !== undefined;
    const value = isImport ? (m[2] ?? m[3] ?? m[4]) : (m[5] ?? m[6] ?? m[7]);
    if (!value) continue;
    const end = m.index + m[0].lastIndexOf(value) + value.length;
    out.push({ start: end - value.length, end, value, kind: isImport ? 'import' : 'url' });
  }
  return out;
}

/** The stylesheet with each address `to` has an answer for replaced by it; the rest are as they were. */
export function rewriteCss(css: string, to: (ref: CssRef) => string | null): string {
  let out = '';
  let at = 0;
  for (const ref of cssRefs(css)) {
    const replacement = to(ref);
    if (replacement === null) continue;
    out += css.slice(at, ref.start) + replacement;
    at = ref.end;
  }
  return out + css.slice(at);
}
