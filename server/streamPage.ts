import type http from 'node:http';
import zlib from 'node:zlib';
import { PageRewriter, type Rewrite } from './pageRewrite.ts';

type Headers = http.IncomingHttpHeaders;

/** A page bigger than this isn't a page: a small response could otherwise fill the memory. */
export const MAX_PAGE = 64 * 1024 * 1024;

/** What unpacks a page sent compressed; null when it isn't; undefined for an encoding this can't read. */
function unpacker(encoding: string | undefined): zlib.Gunzip | zlib.BrotliDecompress | zlib.Inflate | null | undefined {
  switch (encoding) {
    case 'gzip':
    case 'x-gzip':
      return zlib.createGunzip();
    case 'br':
      return zlib.createBrotliDecompress();
    case 'deflate':
      return zlib.createInflate();
    case undefined:
    case 'identity':
      return null;
    default:
      return undefined;
  }
}

/**
 * Whether the response holds a whole page to rewrite. One with no body (a `HEAD`, 204, 304, 1xx) keeps its headers as
 * they came, its length included, and part of a page asked for by range (206, `content-range`) would no longer match
 * the range it says it is.
 */
export function wholePageIn(method: string | undefined, status: number, headers: Headers): boolean {
  if (method === 'HEAD' || status < 200 || status === 204 || status === 304) return false;
  return status !== 206 && headers['content-range'] === undefined;
}

interface Head {
  status: number;
  message: string | undefined;
  /** The headers to send as they are, should the page go on untouched. */
  headers: Headers;
}

/**
 * A page from the app, rewritten (`PageRewriter`) and sent on as it comes, so a page streamed from the server shows
 * its first paint while the rest is still coming. A page that can't be unpacked goes on untouched, as it came, if
 * nothing of it has gone yet; if it breaks off later, so does the response.
 */
export function streamPage(up: http.IncomingMessage, res: http.ServerResponse, head: Head, rewrite: Rewrite): void {
  const unpack = unpacker(up.headers['content-encoding']);
  if (unpack === undefined || !wholePageIn(res.req.method, head.status, up.headers)) {
    res.writeHead(head.status, head.message, head.headers);
    up.pipe(res);
    return;
  }
  new PageStream(up, res, head, rewrite, unpack).start();
}

class PageStream {
  private readonly rewriter: PageRewriter;
  private readonly headers: Headers;
  /** What came in before anything went out, to send untouched if it turns out it can't be unpacked. */
  private untouched: Buffer[] = [];
  private asItCame = false;
  private size = 0;

  constructor(
    private readonly up: http.IncomingMessage,
    private readonly res: http.ServerResponse,
    private readonly head: Head,
    rewrite: Rewrite,
    private readonly unpack: zlib.Gunzip | zlib.BrotliDecompress | zlib.Inflate | null,
  ) {
    this.rewriter = new PageRewriter(rewrite);
    this.headers = { ...head.headers };
    // Its length changes, and it goes on unpacked, in chunks.
    for (const name of ['content-encoding', 'content-length', 'transfer-encoding']) delete this.headers[name];
  }

  start(): void {
    const { up, unpack } = this;
    if (!unpack) {
      up.on('data', (chunk: Buffer) => this.page(chunk));
      up.on('end', () => this.end());
      return;
    }
    up.on('data', (chunk: Buffer) => this.packed(chunk));
    up.on('end', () => (this.asItCame ? this.res.end() : unpack.end()));
    unpack.on('data', (chunk: Buffer) => this.page(chunk));
    unpack.on('end', () => this.end());
    unpack.on('error', () => this.cantUnpack());
  }

  private packed(chunk: Buffer): void {
    if (this.asItCame) {
      this.send(chunk);
      return;
    }
    if (!this.res.headersSent) this.untouched.push(chunk);
    this.unpack?.write(chunk);
  }

  private page(chunk: Buffer): void {
    this.size += chunk.length;
    if (this.size > MAX_PAGE) {
      this.up.destroy();
      this.res.destroy();
      return;
    }
    this.send(this.rewriter.push(chunk.toString('latin1')));
  }

  private end(): void {
    this.send(this.rewriter.end());
    this.writeHead();
    this.res.end();
  }

  private cantUnpack(): void {
    if (this.res.headersSent) {
      this.res.destroy();
      return;
    }
    this.asItCame = true;
    this.res.writeHead(this.head.status, this.head.message, this.head.headers);
    for (const chunk of this.untouched.splice(0)) this.send(chunk);
    if (this.up.complete) this.res.end();
  }

  private writeHead(): void {
    if (!this.res.headersSent) this.res.writeHead(this.head.status, this.head.message, this.headers);
    this.untouched = [];
  }

  /** Out now, holding the app back while the browser catches up. */
  private send(out: string | Buffer): void {
    if (!out.length || this.res.destroyed) return;
    if (!this.asItCame) this.writeHead();
    const more = this.res.write(typeof out === 'string' ? Buffer.from(out, 'latin1') : out);
    if (!more && !this.up.isPaused()) {
      this.up.pause();
      this.res.once('drain', () => this.up.resume());
    }
  }
}
