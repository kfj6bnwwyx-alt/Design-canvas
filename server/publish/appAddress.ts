// Which addresses in a draft or a stylesheet are the app's own, to copy a file from. Anything else is left as written.

/** Longer than any address a page needs. */
const MAX_ADDRESS = 2000;

// biome-ignore lint/suspicious/noControlCharactersInRegex: a browser skips these in an address, so one with them isn't read
const ODD = /[\u0000-\u001f\u007f\\]/;

/**
 * The address of the app's file that `value` names, with no query or fragment, or null when it isn't one.
 *
 * In a draft (no `base`) only a path from the root counts, as the canvas answers one from the app, or the app's own
 * address: a path that goes from the draft's own address would have gone to a draft. In a stylesheet it goes from the
 * stylesheet's address, `base`. Another site, another port, `data:` and the like are none of them the app's.
 */
export function appUrl(value: string, origin: string, base?: string): string | null {
  const v = value.trim();
  if (!v || v.length > MAX_ADDRESS || ODD.test(v)) return null;
  if (!base && (v.startsWith('//') || !(v.startsWith('/') || /^https?:/i.test(v)))) return null;
  try {
    const url = new URL(v, base ?? `${origin}/`);
    return url.origin === origin ? `${origin}${url.pathname}` : null;
  } catch {
    return null;
  }
}
