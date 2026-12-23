import type http from 'node:http';

/**
 * Safe mode: the iframe runs the real app against its real backend, so a click
 * in Interact mode can write to the dev database. With safe mode on, the proxy
 * refuses the app's writes (anything but GET, HEAD and OPTIONS, and websockets
 * other than HMR) instead of forwarding them. See SPEC.md section 1.
 */
export interface SafeMode {
  /** Path prefixes whose writes are let through, e.g. a read-only `POST /api/search`. */
  allow: string[];
  onBlocked: (blocked: BlockedRequest) => void;
  /** Where the project's own config says its hot updates' socket is (detect/viteHmr.ts), when it isn't at `/`. */
  hmrPath?: () => Promise<string | null>;
}

export interface BlockedRequest {
  kind: 'http' | 'websocket';
  method: string;
  /** Path and query, as the app requested it. */
  path: string;
}

const READS = new Set(['GET', 'HEAD', 'OPTIONS']);

// Dev-server HMR sockets, which must keep working: Vite (by subprotocol),
// webpack-dev-server, Next.js, Angular CLI and webpack-hot-middleware (by exact
// path: `/ws/chat` is the app's own socket, not HMR).
const HMR_PROTOCOLS = ['vite-hmr', 'vite-ping'];
const HMR_PATHS = ['/ws', '/sockjs-node', '/_next/webpack-hmr', '/ng-cli-ws', '/__webpack_hmr'];

/** Whether an app might take this path for one higher up, however it's written: `/a/../b`, `/a/..%2fb`, `/a/%2e%2e/b`. */
function climbs(pathname: string): boolean {
  try {
    const decoded = decodeURIComponent(decodeURIComponent(pathname));
    return decoded.includes('\\') || decoded.split('/').includes('..');
  } catch {
    return true;
  }
}

/** Whether `path` (with any query) falls under one of the `prefixes`, on a segment boundary. */
export function underPrefix(path: string, prefixes: string[]): boolean {
  const pathname = path.split(/[?#]/)[0];
  if (climbs(pathname)) return false;
  return prefixes.some((p) => {
    const prefix = p.endsWith('/') ? p.slice(0, -1) : p;
    return pathname === prefix || pathname.startsWith(`${prefix}/`) || (prefix === '' && pathname.startsWith('/'));
  });
}

/** The request safe mode refuses, or null when it may go through. */
export function blockedRequest(req: http.IncomingMessage, safe: SafeMode): BlockedRequest | null {
  const method = (req.method ?? 'GET').toUpperCase();
  const path = req.url ?? '/';
  if (READS.has(method) || underPrefix(path, safe.allow)) return null;
  return { kind: 'http', method, path };
}

/** Whether an upgrade asks for Vite's hot updates, by the protocol its client uses. A page can ask for any. */
function asksForHmr(req: http.IncomingMessage): boolean {
  const protocols = String(req.headers['sec-websocket-protocol'] ?? '')
    .split(',')
    .map((p) => p.trim());
  return protocols.some((p) => HMR_PROTOCOLS.includes(p));
}

/** The websocket upgrade safe mode refuses, or null for HMR and allowed paths. */
export async function blockedUpgrade(req: http.IncomingMessage, safe: SafeMode): Promise<BlockedRequest | null> {
  const path = req.url ?? '/';
  const pathname = path.split(/[?#]/)[0];
  // A page can ask for any protocol, so that only counts where Vite listens: at `/`, or the one place its config says.
  if (asksForHmr(req) && (pathname === '/' || pathname === (await safe.hmrPath?.()))) return null;
  if (HMR_PATHS.includes(pathname) || underPrefix(path, safe.allow)) return null;
  return { kind: 'websocket', method: 'GET', path };
}

export const BLOCKED_HEADER = 'x-canvas-safe-mode';

export function refusalBody(b: BlockedRequest): string {
  return JSON.stringify({
    error: 'blocked by canvas safe mode',
    request: `${b.method} ${b.path}`,
    hint: 'Restart the canvas with --allow <path> to let this through, or without --safe.',
  });
}
