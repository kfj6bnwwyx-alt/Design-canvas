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

/** A hash that names a route (`#/orders`, `#!/orders`) rather than a spot on the page. */
export const isHashRoute = (path: string) => {
  const at = path.indexOf('#');
  return at >= 0 && /^#!?\//.test(path.slice(at));
};

/** What makes a page its own: the path and query, and the hash too when the app routes by it. */
export const pageKey = (path: string) => (isHashRoute(path) ? path : withoutHash(path));

/** Two paths show the same page when their keys match: a plain #anchor doesn't count, a #/route does. */
export const samePage = (a: string, b: string) => pageKey(a) === pageKey(b);
