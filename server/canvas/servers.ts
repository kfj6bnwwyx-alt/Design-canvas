import http from 'node:http';
import type { AddressInfo } from 'node:net';
import { DRAFT_BASE } from '../../src/shared/drafts.ts';
import { SNAPSHOT_BASE } from '../../src/shared/snapshots.ts';
import { type AskedPaths, passToSite } from '../askedPaths.ts';
import { type DraftFiles, serveDraft, serveNoApp } from '../drafts.ts';
import { BASE, json, localHost, safely } from '../http.ts';
import { EARLY_PATH, INSPECTOR_PATH } from '../inject.ts';
import type { TargetProxy } from '../proxy.ts';
import type { ReaderScript, SnapshotInspector } from '../snapshotPage.ts';
import { type SnapshotFiles, serveSnapshot } from '../snapshots.ts';

/** On this machine only: the canvas has no sign-in, and it can run things. */
export const LOOPBACK = '127.0.0.1';

export const listen = (s: http.Server, port: number) =>
  new Promise<number>((resolve, reject) => {
    s.once('error', reject);
    s.listen(port, LOOPBACK, () => resolve((s.address() as AddressInfo).port));
  });

/**
 * Shell responses can't be framed: the app (or any page) can't embed the canvas to steer clicks. And this page is the
 * one that can say yes for the person, so it runs no script but its own. Vite's dev mode needs an inline one.
 */
const shellHeaders = (dev: boolean) => ({
  'x-frame-options': 'DENY',
  'content-security-policy': `frame-ancestors 'none'${dev ? '' : "; script-src 'self'; object-src 'none'; base-uri 'none'"}`,
});

/** The canvas's origin: everything goes through `routes`, unframeable. */
export function shellServer(routes: http.RequestListener, dev = false): http.Server {
  const headers = Object.entries(shellHeaders(dev));
  const server = http.createServer((req, res) => {
    for (const [name, value] of headers) res.setHeader(name, value);
    routes(req, res);
  });
  // Shell HMR runs on its own port in dev; nothing else upgrades on the canvas's port.
  server.on('upgrade', (_req, socket) => socket.destroy());
  return server;
}

/** The board that may switch a snapshot's inspector on: the canvas's, on the host this request came in on. */
function readerOf(req: http.IncomingMessage, shellPort: number, script: ReaderScript): SnapshotInspector {
  const host = (req.headers.host ?? LOOPBACK).replace(/:\d+$/, '');
  return { script, board: `http://${host}:${shellPort}` };
}

async function inspectorFor(
  req: http.IncomingMessage,
  shellPort: number,
  read?: () => Promise<ReaderScript | null>,
): Promise<SnapshotInspector | undefined> {
  const script = read && (await read());
  return script ? readerOf(req, shellPort, script) : undefined;
}

/** A port on the host this request came in on, so a page on `localhost` stays on `localhost`. */
function originOn(req: http.IncomingMessage, port: number): string {
  const host = (req.headers.host ?? LOOPBACK).replace(/:\d+$/, '');
  return `http://${host}:${port}`;
}

/**
 * What a draft loads for its look: an image or stylesheet the app's own pages didn't ask for. It goes without its query,
 * since `<img src="/?data=...">` is the one way left for a draft to put something in the app's log or, with something
 * like an image optimizer's `?url=`, further. A path can still say something, but only to the app.
 */
export function forTheApp(req: Pick<http.IncomingMessage, 'url' | 'headers'>): string {
  const url = req.url ?? '/';
  const site = req.headers['sec-fetch-site'];
  const dest = req.headers['sec-fetch-dest'];
  const elsewhere = typeof site === 'string' && site !== 'same-origin' && site !== 'none';
  return elsewhere && dest !== 'document' && dest !== 'iframe' ? url.split('?')[0] : url;
}

const isFont = (req: Pick<http.IncomingMessage, 'headers'>) => req.headers['sec-fetch-dest'] === 'font';

/**
 * The drafts' origin, when it asks for a font: the one it may be told it can use. A font is always fetched with CORS,
 * and a draft or a last-seen snapshot wears the app's (`draftCsp`), which an app served as plain files allows no one.
 * A page can't claim to be loading a font, and a font's bytes aren't given to its scripts, so nothing else gets out.
 */
export function fontForDrafts(req: Pick<http.IncomingMessage, 'headers'>, draftOrigin: string): string | null {
  return isFont(req) && req.headers.origin === draftOrigin ? draftOrigin : null;
}

/**
 * Lets the drafts' origin use the font this request is for. Every font says its answer depends on who asked, or the
 * browser would hand a draft the copy it kept for the app's own page, which allows no one. The app's own word on
 * either header, if it has one, replaces this.
 */
function allowFont(req: http.IncomingMessage, res: http.ServerResponse, draftOrigin: string): void {
  if (!isFont(req)) return;
  res.setHeader('vary', 'Origin');
  const allowed = fontForDrafts(req, draftOrigin);
  if (allowed) res.setHeader('access-control-allow-origin', allowed);
}

/** For a draft's path the site's own pages haven't loaded: kept by no cache, since they may yet. */
const notAsked = (res: http.ServerResponse) =>
  res
    .writeHead(404, { 'content-type': 'text/plain; charset=utf-8', 'cache-control': 'no-store' })
    .end('No page of the site has loaded this yet.');

const moved = (res: http.ServerResponse, location: string) => res.writeHead(302, { location }).end();

interface AppServerOptions {
  /** What a site elsewhere has been asked for by its own pages (askedPaths.ts). */
  asked: AskedPaths;
  proxy: TargetProxy;
  inspector: (res: http.ServerResponse) => Promise<void>;
  /** The script that runs before the page's own (src/inspector/early.ts). */
  early?: (res: http.ServerResponse) => Promise<void>;
  /** Where drafts are served, known once it's listening. */
  draftPort: () => number;
  appPort: () => number;
  noApp?: boolean;
}

/** The app's origin: the proxied app and the inspector it loads; the canvas itself isn't served here. */
export function appServer({
  proxy,
  asked,
  inspector,
  early,
  draftPort,
  appPort,
  noApp,
}: AppServerOptions): http.Server {
  // The canvas's own scripts that pages here load, by path.
  const scripts = new Map([[INSPECTOR_PATH, inspector]]);
  if (early) scripts.set(EARLY_PATH, early);
  const toTarget = (req: http.IncomingMessage, res: http.ServerResponse) => {
    if (proxy.keepsCookies && !passToSite(req, res, asked)) return notAsked(res);
    return proxy.web(req, res);
  };
  const app = http.createServer(
    safely((req, res) => {
      if (!localHost(req)) return json(res, { error: 'forbidden' }, 403);
      // A worker would outlive this project on this origin, and read and rewrite the next project's pages.
      if (req.headers['service-worker']) return json(res, { error: 'no service workers in the canvas' }, 403);
      const url = req.url ?? '/';
      const script = scripts.get(url.split('?')[0]);
      if (script) return script(res);
      if (url.startsWith(DRAFT_BASE)) return moved(res, originOn(req, draftPort()) + url);
      if (noApp) return serveNoApp(res, originOn(req, appPort()), proxy.shellPort);
      if (url === '/__canvas' || url.startsWith(BASE)) {
        return res
          .writeHead(404, { 'content-type': 'text/plain; charset=utf-8' })
          .end('The canvas is on its own port.');
      }
      req.url = forTheApp(req);
      allowFont(req, res, originOn(req, draftPort()));
      return toTarget(req, res);
    }),
  );
  app.on('upgrade', (req, socket, head) => {
    if (noApp || !localHost(req) || (req.url ?? '').startsWith(BASE)) return void socket.destroy();
    proxy.upgrade(req, socket, head).catch(() => socket.destroy());
  });
  return app;
}

interface DraftServerOptions {
  drafts: DraftFiles;
  /** Last-seen snapshots of screens, served here with nothing in them able to run. */
  snapshots?: SnapshotFiles;
  inspector: (res: http.ServerResponse) => Promise<void>;
  /** The inspector that only reads, which a snapshot carries in itself to be inspected; null where it can't be one. */
  snapshotReader?: () => Promise<ReaderScript | null>;
  appPort: () => number;
  shellPort: () => number;
}

/**
 * The drafts' origin: drafts and the inspector, each draft under `draftCsp`, and nothing else. A same-origin page with
 * no such policy would let a draft's script out through it, so anything else goes to the app, as a different origin.
 */
export function draftServer({
  drafts,
  snapshots,
  inspector,
  snapshotReader,
  appPort,
  shellPort,
}: DraftServerOptions): http.Server {
  const server = http.createServer(
    safely((req, res) => {
      if (!localHost(req)) return json(res, { error: 'forbidden' }, 403);
      const url = req.url ?? '/';
      const appOrigin = originOn(req, appPort());
      if (url.split('?')[0] === INSPECTOR_PATH) return inspector(res);
      if (url.startsWith(DRAFT_BASE)) return serveDraft(drafts, url, res, appOrigin, shellPort());
      if (snapshots && url.startsWith(SNAPSHOT_BASE))
        return inspectorFor(req, shellPort(), snapshotReader).then((reader) =>
          serveSnapshot(snapshots, url, res, appOrigin, reader),
        );
      return moved(res, appOrigin + url);
    }),
  );
  server.on('upgrade', (_req, socket) => socket.destroy());
  return server;
}
