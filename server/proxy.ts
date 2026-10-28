import http from 'node:http';
import https from 'node:https';
import type { Duplex } from 'node:stream';
import zlib from 'node:zlib';
import { injectInspector, wantsInjection } from './inject.ts';

type Headers = http.IncomingHttpHeaders;

// Headers that would stop the proxied page from loading in the canvas iframe or
// running the injected script.
const BLOCKING_HEADERS = ['x-frame-options', 'content-security-policy', 'content-security-policy-report-only'];

/**
 * A pass-through proxy to `target`. HTML documents get the inspector script
 * injected; everything else, including websocket upgrades (HMR), is streamed
 * through untouched apart from origin rewriting.
 */
export class TargetProxy {
  readonly target: URL;
  private readonly agent: typeof http | typeof https;

  constructor(target: string) {
    this.target = new URL(target);
    this.agent = this.target.protocol === 'https:' ? https : http;
  }

  /** Rewrite headers so the target sees requests as if made to it directly. */
  private upstreamHeaders(req: http.IncomingMessage, inject: boolean): Headers {
    const proxyOrigin = `http://${req.headers.host}`;
    const headers: Headers = { ...req.headers, host: this.target.host };
    for (const name of ['origin', 'referer'] as const) {
      const value = headers[name];
      if (typeof value === 'string' && value.startsWith(proxyOrigin)) {
        headers[name] = this.target.origin + value.slice(proxyOrigin.length);
      }
    }
    // We need to read and rewrite HTML bodies, so ask for them uncompressed.
    if (inject) headers['accept-encoding'] = 'identity';
    return headers;
  }

  private downstreamHeaders(headers: Headers): Headers {
    const out: Headers = { ...headers };
    for (const name of BLOCKING_HEADERS) delete out[name];
    const location = out.location;
    if (typeof location === 'string' && location.startsWith(this.target.origin)) {
      out.location = location.slice(this.target.origin.length) || '/';
    }
    return out;
  }

  web(req: http.IncomingMessage, res: http.ServerResponse): void {
    const inject = wantsInjection(req.headers);
    const upstream = this.agent.request(
      {
        protocol: this.target.protocol,
        hostname: this.target.hostname,
        port: this.target.port,
        method: req.method,
        path: req.url,
        headers: this.upstreamHeaders(req, inject),
      },
      (up) => {
        const headers = this.downstreamHeaders(up.headers);
        const isHtml = String(up.headers['content-type'] ?? '').includes('text/html');
        if (!inject || !isHtml) {
          res.writeHead(up.statusCode ?? 502, up.statusMessage, headers);
          up.pipe(res);
          return;
        }
        const chunks: Buffer[] = [];
        up.on('data', (c: Buffer) => chunks.push(c));
        up.on('end', () => {
          let body: Buffer = Buffer.concat(chunks);
          try {
            body = decode(body, up.headers['content-encoding']);
          } catch {
            // Undecodable: pass the original bytes through untouched.
            res.writeHead(up.statusCode ?? 502, up.statusMessage, headers);
            res.end(body);
            return;
          }
          const out = Buffer.from(injectInspector(body.toString('utf8')), 'utf8');
          delete headers['content-encoding'];
          delete headers['transfer-encoding'];
          headers['content-length'] = String(out.length);
          res.writeHead(up.statusCode ?? 200, up.statusMessage, headers);
          res.end(out);
        });
        up.on('error', () => res.destroy());
      },
    );
    upstream.on('error', (err) => {
      if (res.headersSent) return res.destroy();
      res.writeHead(502, { 'content-type': 'text/html; charset=utf-8' });
      res.end(unreachablePage(this.target.href, err.message));
    });
    req.pipe(upstream);
  }

  /** Tunnel a websocket upgrade (Vite/webpack/Angular HMR) to the target. */
  upgrade(req: http.IncomingMessage, socket: Duplex, head: Buffer): void {
    socket.on('error', () => socket.destroy());
    const upstream = this.agent.request({
      protocol: this.target.protocol,
      hostname: this.target.hostname,
      port: this.target.port,
      method: req.method,
      path: req.url,
      headers: this.upstreamHeaders(req, false),
    });
    upstream.on('upgrade', (up, upSocket, upHead) => {
      socket.write(statusLine(up) + rawHeaders(up.rawHeaders) + '\r\n');
      if (upHead.length) socket.write(upHead);
      if (head.length) upSocket.write(head);
      upSocket.on('error', () => socket.destroy());
      socket.on('close', () => upSocket.destroy());
      upSocket.pipe(socket).pipe(upSocket);
    });
    // The target answered with a normal response (e.g. 400/404) instead of upgrading.
    upstream.on('response', (up) => {
      socket.write(statusLine(up) + rawHeaders(up.rawHeaders) + '\r\n');
      up.pipe(socket);
    });
    upstream.on('error', () => socket.destroy());
    upstream.end();
  }
}

function decode(body: Buffer, encoding: string | undefined): Buffer {
  switch (encoding) {
    case 'gzip':
      return zlib.gunzipSync(body);
    case 'br':
      return zlib.brotliDecompressSync(body);
    case 'deflate':
      return zlib.inflateSync(body);
    case undefined:
    case 'identity':
      return body;
    default:
      throw new Error(`unsupported content-encoding ${encoding}`);
  }
}

function statusLine(res: http.IncomingMessage): string {
  return `HTTP/1.1 ${res.statusCode} ${res.statusMessage}\r\n`;
}

function rawHeaders(raw: string[]): string {
  let out = '';
  for (let i = 0; i < raw.length; i += 2) out += `${raw[i]}: ${raw[i + 1]}\r\n`;
  return out;
}

function unreachablePage(target: string, reason: string): string {
  const esc = (s: string) => s.replace(/[&<>"]/g, (c) => `&#${c.charCodeAt(0)};`);
  return `<!doctype html><meta charset="utf-8"><title>Target unreachable</title>
<body style="font:14px/1.5 system-ui;padding:32px;color:#333">
<h1 style="font-size:18px">Canvas can't reach ${esc(target)}</h1>
<p>Is the dev server running? (${esc(reason)})</p>
<p>Start it, then reload.</p></body>`;
}
