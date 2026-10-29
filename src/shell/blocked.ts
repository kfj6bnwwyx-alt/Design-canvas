// Writes that safe mode refused (see server/safe.ts), as the shell shows them.

export interface Blocked {
  kind: 'http' | 'websocket';
  method: string;
  path: string;
}

export interface BlockedNotice extends Blocked {
  /** How many times in a row this same request was refused. */
  count: number;
  /** When it was last refused, in ms; notices fade a while after this. */
  at: number;
}

/** Notices on screen at once; older ones drop off. */
export const MAX_NOTICES = 3;
/** How long a notice stays after its request was last refused. */
export const NOTICE_MS = 6000;

const same = (a: Blocked, b: Blocked) => a.kind === b.kind && a.method === b.method && a.path === b.path;

/**
 * Add a refused request to the notices, newest last. Repeats of a request
 * already shown (an app retrying, a polling form) bump its count instead of
 * stacking up.
 */
export function addNotice(notices: BlockedNotice[], b: Blocked, now: number): BlockedNotice[] {
  const prior = notices.find((n) => same(n, b));
  const rest = notices.filter((n) => n !== prior);
  const next: BlockedNotice = { kind: b.kind, method: b.method, path: b.path, count: (prior?.count ?? 0) + 1, at: now };
  return [...rest, next].slice(-MAX_NOTICES);
}

/** Notices still within their time on screen. */
export function liveNotices(notices: BlockedNotice[], now: number): BlockedNotice[] {
  return notices.filter((n) => now - n.at < NOTICE_MS);
}

/** A server event payload, checked before it reaches the UI. */
export function parseBlocked(data: unknown): Blocked | null {
  if (typeof data !== 'object' || data === null) return null;
  const { kind, method, path } = data as Record<string, unknown>;
  if ((kind !== 'http' && kind !== 'websocket') || typeof method !== 'string' || typeof path !== 'string') return null;
  return { kind, method, path };
}

/** One line for a notice, e.g. `POST /api/orders` or `websocket /socket`. */
export function describeBlocked(b: Blocked): string {
  return `${b.kind === 'websocket' ? 'websocket' : b.method} ${b.path}`;
}
