import type http from 'node:http';

export const BASE = '/__canvas/';

/**
 * Whether a request may reach the canvas at all. It listens on this machine only, so any web page the user has open
 * could otherwise call it: browsers send an Origin header on cross-site requests, and it must be our own. Requests
 * without one (another program, an MCP client, and a page's own GET, `<img>` or link) pass here; a route that reads is
 * held to the page's key besides (routes/keyless.ts), and whatever acts to `fromOwnPage` (`mayAct` in routes/route.ts).
 * Nothing a GET does may matter still.
 */
export function sameOrigin(req: http.IncomingMessage): boolean {
  // A browser says so even where it sends no Origin, as with an `<img>` or an event stream. Opening a link is fine.
  if (req.headers['sec-fetch-site'] === 'cross-site' && req.headers['sec-fetch-dest'] !== 'document') return false;
  const origin = req.headers.origin;
  if (origin === undefined) return true;
  return origin === `http://${req.headers.host}`;
}

/**
 * Whether this came from the canvas's own page, which alone may act for the person. A browser puts an Origin on every
 * request but a `GET` or `HEAD`, so one of those can't be told this way.
 */
export const fromOwnPage = (req: http.IncomingMessage): boolean => req.headers.origin !== undefined && sameOrigin(req);

/**
 * Whether the Host header names this machine. Guards against DNS rebinding,
 * where an attacker's domain resolves to 127.0.0.1 to reach the canvas.
 */
export function localHost(req: http.IncomingMessage): boolean {
  return isThisMachine((req.headers.host ?? '').replace(/:\d+$/, ''));
}

/** Whether a host name means this machine, as `URL` or a Host header writes it. */
export function isThisMachine(hostname: string): boolean {
  const host = hostname.replace(/^\[|\]$/g, '');
  return host === 'localhost' || host === '127.0.0.1' || host === '::1' || host.endsWith('.localhost');
}

const MAX_BODY = 1_000_000;

/** A request the canvas won't take, with the status that says why. */
export class BadRequest extends Error {
  constructor(
    message: string,
    readonly status = 400,
  ) {
    super(message);
  }
}

/** The request body as JSON; rejects bodies that are too long or don't parse. */
export function readJson(req: http.IncomingMessage, max = MAX_BODY): Promise<unknown> {
  return new Promise((resolve, reject) => {
    const chunks: Buffer[] = [];
    let size = 0;
    req.on('data', (c: Buffer) => {
      size += c.length;
      if (size > max) {
        // The rest is read and dropped, so the person hears why rather than losing the connection.
        reject(new BadRequest('That is too large for the canvas to take.', 413));
        chunks.length = 0;
      } else chunks.push(c);
    });
    req.on('end', () => {
      try {
        resolve(JSON.parse(Buffer.concat(chunks).toString('utf8') || 'null'));
      } catch {
        reject(new BadRequest('invalid JSON'));
      }
    });
    req.on('error', reject);
  });
}

export function json(res: http.ServerResponse, data: unknown, status = 200): void {
  res.writeHead(status, { 'content-type': 'application/json', 'cache-control': 'no-store' });
  res.end(JSON.stringify(data));
}

export function fail(res: http.ServerResponse, err: Error): void {
  if (!res.headersSent) res.writeHead(500, { 'content-type': 'text/plain; charset=utf-8' });
  res.end(err.message);
}

/** Answer that a request couldn't be used, as JSON, with the status its error carries. */
export function refuse(res: http.ServerResponse, err: Error): void {
  json(res, { error: err.message }, err instanceof BadRequest ? err.status : 400);
}

export const escapeHtml = (s: string) => s.replace(/[&<>"]/g, (c) => `&#${c.charCodeAt(0)};`);

/** A handler, sync or async. */
export type Handler = (req: http.IncomingMessage, res: http.ServerResponse) => unknown;

/** Whatever a handler does, the canvas stays up and the request gets an answer: one bad URL mustn't end a run. */
export const safely =
  (handle: Handler): http.RequestListener =>
  (req, res) => {
    const failed = (err: unknown) => fail(res, err instanceof Error ? err : new Error(String(err)));
    try {
      Promise.resolve(handle(req, res)).catch(failed);
    } catch (err) {
      failed(err);
    }
  };
