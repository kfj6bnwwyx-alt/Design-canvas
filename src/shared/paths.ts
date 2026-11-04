const MAX_PATH = 2048;
const PROBE = 'http://canvas.invalid';
const hasControl = (v: string) => [...v].some((c) => c.charCodeAt(0) < 0x20 || c.charCodeAt(0) === 0x7f);

/**
 * A path on the app and nowhere else. `//host`, `/\\host` or `/\t/host` (browsers and `URL` drop tabs and newlines) all
 * start with a slash and go to another site, so control characters are refused and the path must resolve on our origin.
 */
export const isPath = (v: unknown): v is string => {
  if (typeof v !== 'string' || v.length > MAX_PATH || !v.startsWith('/') || hasControl(v)) return false;
  try {
    return new URL(v, PROBE).origin === PROBE;
  } catch {
    return false;
  }
};

/** A path without its #hash, which names a spot on the page rather than another page. */
export const withoutHash = (path: string) => path.split('#')[0];

/** Two paths show the same page when they match without their #hash. */
export const samePage = (a: string, b: string) => withoutHash(a) === withoutHash(b);
