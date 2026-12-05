import http from 'node:http';
import https from 'node:https';
import type { Duplex } from 'node:stream';
import zlib from 'node:zlib';
import { AppAddress } from './appAddress.ts';
import { CookieJar } from './cookieJar.ts';
import { escapeHtml, isThisMachine, sameOrigin } from './http.ts';
import { injectInspector, localizeLinks, wantsInjection } from './inject.ts';
import { BLOCKED_HEADER, blockedRequest, blockedUpgrade, refusalBody, type SafeMode } from './safe.ts';

type Headers = http.IncomingHttpHeaders;

// Headers that would stop the proxied page from loading in the canvas iframe or
// running the injected script.
const BLOCKING_HEADERS = ['x-frame-options', 'content-security-policy', 'content-security-policy-report-only'];

/** What's different when the target is a deployed site rather than a dev server. */
export interface ReviewOptions {
  /** Sent with every request, for example a preview's protection bypass. */
  headers?: Record<string, string>;
}

/**
 * A pass-through proxy to `target`. HTML documents get the inspector script
 * injected; everything else, including websocket upgrades (HMR), is streamed
 * through untouched apart from origin rewriting. With `safe`, the app's writes
 * are refused instead (see safe.ts).
 */
export class TargetProxy {
  readonly target: URL;
  /** Where requests go: the target, or the port its dev server came up on instead (see appAddress.ts). */
  readonly address: AppAddress;
  readonly safe: SafeMode | null;
  private readonly agent: typeof http | typeof https;
  /**
   * The site's cookies stay here rather than in the browser, which would share them with every app on `localhost`. A
   * deployed site, reviewed or not: no last-seen snapshots of it are kept either (server/snapshots.ts).
   */
  readonly keepsCookies: boolean;

  /** The canvas's port, written into the inspector tag so only the canvas can switch the inspector on. */
  shellPort: number | undefined;

  constructor(
    target: string,
    safe: SafeMode | null = null,
    shellPort?: number,
    private readonly review?: ReviewOptions,
    private readonly jar = new CookieJar(),
  ) {
    this.address = new AppAddress(target);
    this.target = this.address.named;
    this.safe = safe;
    this.shellPort = shellPort;
    this.agent = this.target.protocol === 'https:' ? https : http;
    this.keepsCookies = !!review || !isThisMachine(this.target.hostname);
  }

  /** Rewrite headers so the target sees requests as if made to it directly. */
  private upstreamHeaders(req: http.IncomingMessage, inject: boolean): Headers {
    const proxyOrigin = `http://${req.headers.host}`;
    const live = this.address.live;
    const headers: Headers = { ...req.headers, host: live.host };
    if (this.keepsCookies) this.forAnotherMachine(headers);
    for (const name of ['origin', 'referer'] as const) {
      const value = headers[name];
      if (typeof value === 'string' && value.startsWith(proxyOrigin)) {
        headers[name] = live.origin + value.slice(proxyOrigin.length);
      }
    }
    // We need to read and rewrite HTML bodies, so ask for them uncompressed.
    if (inject) headers['accept-encoding'] = 'identity';
    return headers;
  }

  /**
   * What goes to a site off this machine in place of what this browser would send: `localhost` cookies and sign-ins
   * belong to local apps, so they don't leave. A browser adds those by itself, but a bearer token comes from the page's
   * own script, so it's the site's to send, unless the site is under review, where the canvas is the only one signed in.
   */
  private forAnotherMachine(headers: Headers): void {
    const { authorization } = headers;
    for (const name of ['cookie', 'authorization', 'proxy-authorization']) delete headers[name];
    if (!this.review && /^bearer\s/i.test(authorization ?? '')) headers.authorization = authorization;
    const cookie = this.jar.header();
    if (cookie) headers.cookie = cookie;
    Object.assign(headers, this.review?.headers);
  }

  private downstreamHeaders(headers: Headers): Headers {
    const out: Headers = { ...headers };
    for (const name of BLOCKING_HEADERS) delete out[name];
    const location = out.location;
    const path = typeof location === 'string' ? this.address.pathOf(location) : null;
    if (path !== null) out.location = path;
    if (this.keepsCookies && out['set-cookie']) {
      this.jar.take(out['set-cookie']);
      delete out['set-cookie'];
    }
    return out;
  }

  private answer(up: http.IncomingMessage, res: http.ServerResponse, inject: boolean): void {
    // The app going down halfway through must show as a broken response, not one that never ends.
    up.on('error', () => res.destroy());
    const headers = this.downstreamHeaders(up.headers);
    if (!inject || !String(up.headers['content-type'] ?? '').includes('text/html')) {
      res.writeHead(statusOf(up), up.statusMessage, headers);
      up.pipe(res);
      return;
    }
    const chunks: Buffer[] = [];
    let size = 0;
    up.on('data', (c: Buffer) => {
      size += c.length;
      if (size > MAX_PAGE) res.destroy();
      else chunks.push(c);
    });
    up.on('end', () => {
      try {
        this.sendPage(up, res, headers, Buffer.concat(chunks));
      } catch {
        res.destroy();
      }
    });
  }

  private sendPage(up: http.IncomingMessage, res: http.ServerResponse, headers: Headers, raw: Buffer): void {
    let body: Buffer;
    try {
      body = decode(raw, up.headers['content-encoding']);
    } catch {
      // Undecodable: pass the original bytes through untouched.
      res.writeHead(statusOf(up), up.statusMessage, headers);
      res.end(raw);
      return;
    }
    // One character per byte, so a page in any encoding that keeps ASCII as it is comes through unchanged.
    const page = body.toString('latin1');
    const local = this.review ? localizeLinks(page, this.target.origin) : page;
    // Frames are held only in the person's own app on this machine: a site elsewhere, or under review, isn't theirs to change.
    const out = Buffer.from(injectInspector(local, this.shellPort, { early: !this.keepsCookies }), 'latin1');
    delete headers['content-encoding'];
    delete headers['transfer-encoding'];
    headers['content-length'] = String(out.length);
    res.writeHead(statusOf(up), up.statusMessage, headers);
    res.end(out);
  }

  web(req: http.IncomingMessage, res: http.ServerResponse): void {
    // The site's cookies are lent to whoever asks here, so another site doesn't get to.
    if (this.keepsCookies && req.headers['sec-fetch-site'] === 'cross-site') {
      req.resume();
      res.writeHead(403).end();
      return;
    }
    const blocked = this.safe && blockedRequest(req, this.safe);
    if (blocked) {
      this.safe?.onBlocked(blocked);
      req.resume(); // discard the body; it never reaches the target
      res.writeHead(403, { 'content-type': 'application/json', [BLOCKED_HEADER]: 'blocked' });
      res.end(refusalBody(blocked));
      return;
    }
    const inject = wantsInjection(req.headers);
    const upstream = this.agent.request(
      {
        ...this.address.connection(),
        method: req.method,
        path: req.url,
        headers: this.upstreamHeaders(req, inject),
      },
      (up) => {
        // Whatever comes back is the target's to get wrong, and it mustn't take the canvas down with it.
        try {
          this.answer(up, res, inject);
        } catch {
          res.destroy();
        }
      },
    );
    // Upgrading what wasn't asked to be: nothing's coming, so don't leave the page waiting.
    upstream.on('upgrade', (_up, socket) => {
      socket.destroy();
      res.destroy();
    });
    upstream.on('error', (err) => {
      if (res.headersSent) return res.destroy();
      res.writeHead(502, { 'content-type': 'text/html; charset=utf-8' });
      res.end(unreachablePage(this.address.live.href, err.message));
    });
    // A client that leaves takes its side with it: an event stream to the app would otherwise stay open for good.
    res.once('close', () => upstream.destroy());
    req.pipe(upstream);
  }

  /** Tunnel a websocket upgrade (Vite/webpack/Angular HMR) to the target. */
  upgrade(req: http.IncomingMessage, socket: Duplex, head: Buffer): void {
    socket.on('error', () => socket.destroy());
    // A socket gets the site's cookies too, and opens from this origin when it's the site's own page opening it.
    if (this.keepsCookies && !sameOrigin(req)) {
      socket.end('HTTP/1.1 403 Forbidden\r\ncontent-length: 0\r\nconnection: close\r\n\r\n');
      return;
    }
    const blocked = this.safe && blockedUpgrade(req, this.safe);
    if (blocked) {
      this.safe?.onBlocked(blocked);
      const body = refusalBody(blocked);
      socket.end(
        `HTTP/1.1 403 Forbidden\r\ncontent-type: application/json\r\n${BLOCKED_HEADER}: blocked\r\n` +
          `content-length: ${Buffer.byteLength(body)}\r\nconnection: close\r\n\r\n${body}`,
      );
      return;
    }
    const upstream = this.agent.request({
      ...this.address.connection(),
      method: req.method,
      path: req.url,
      headers: this.upstreamHeaders(req, false),
    });
    upstream.on('upgrade', (up, upSocket, upHead) => {
      socket.write(`${statusLine(up) + rawHeaders(up.rawHeaders)}\r\n`);
      if (upHead.length) socket.write(upHead);
      if (head.length) upSocket.write(head);
      upSocket.on('error', () => socket.destroy());
      socket.on('close', () => upSocket.destroy());
      upSocket.pipe(socket).pipe(upSocket);
    });
    // The target answered with a normal response (e.g. 400/404) instead of upgrading.
    upstream.on('response', (up) => {
      socket.write(`${statusLine(up) + rawHeaders(up.rawHeaders)}\r\n`);
      up.pipe(socket);
    });
    upstream.on('error', () => socket.destroy());
    upstream.end();
  }
}

/** A page bigger than this isn't a page: a small response could otherwise fill the memory. */
const MAX_PAGE = 64 * 1024 * 1024;
const UNPACKING = { maxOutputLength: MAX_PAGE };

/** Sending on a status outside this throws, and any server can answer with one. */
const statusOf = ({ statusCode = 502 }: http.IncomingMessage) =>
  statusCode >= 200 && statusCode <= 999 ? statusCode : 502;

function decode(body: Buffer, encoding: string | undefined): Buffer {
  switch (encoding) {
    case 'gzip':
      return zlib.gunzipSync(body, UNPACKING);
    case 'br':
      return zlib.brotliDecompressSync(body, UNPACKING);
    case 'deflate':
      return zlib.inflateSync(body, UNPACKING);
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

/** How often the page shown for an unreachable target checks whether it's back. */
const RETRY_EVERY = 1500;

function unreachablePage(target: string, reason: string): string {
  return `<!doctype html><meta charset="utf-8"><title>Target unreachable</title>
<body style="font:14px/1.5 system-ui;padding:32px;color:#333">
<h1 style="font-size:18px">Canvas can't reach ${escapeHtml(target)}</h1>
<p>Is the dev server running?${reason ? ` (${escapeHtml(reason)})` : ''}</p>
<p>This page loads by itself once it's up.</p>
<script>setInterval(()=>fetch(location.href,{cache:'no-store'}).then(r=>{if(r.status!==502)location.reload()}).catch(()=>{}),${RETRY_EVERY})</script></body>`;
}
