import type http from 'node:http';

export const BASE = '/__canvas/';

/**
 * Whether a request may change canvas state. The canvas listens on this machine only,
 * so any web page the user has open could otherwise POST to it: browsers send
 * an Origin header on cross-site requests, and it must be our own. Requests
 * without one (curl, MCP clients) come from the user's own machine.
 */
export function sameOrigin(req: http.IncomingMessage): boolean {
  const origin = req.headers.origin;
  if (origin === undefined) return true;
  return origin === `http://${req.headers.host}`;
}

/**
 * Whether the Host header names this machine. Guards against DNS rebinding,
 * where an attacker's domain resolves to 127.0.0.1 to reach the canvas.
 */
export function localHost(req: http.IncomingMessage): boolean {
  const host = (req.headers.host ?? '').replace(/:\d+$/, '').replace(/^\[|\]$/g, '');
  return host === 'localhost' || host === '127.0.0.1' || host === '::1' || host.endsWith('.localhost');
}

const MAX_BODY = 1_000_000;

/** The request body as JSON; rejects bodies over 1 MB or that don't parse. */
export function readJson(req: http.IncomingMessage): Promise<unknown> {
  return new Promise((resolve, reject) => {
    const chunks: Buffer[] = [];
    let size = 0;
    req.on('data', (c: Buffer) => {
      size += c.length;
      if (size > MAX_BODY) {
        reject(new Error('body too large'));
        req.destroy();
      } else chunks.push(c);
    });
    req.on('end', () => {
      try {
        resolve(JSON.parse(Buffer.concat(chunks).toString('utf8') || 'null'));
      } catch {
        reject(new Error('invalid JSON'));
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
