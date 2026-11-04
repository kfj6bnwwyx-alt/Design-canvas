import http from 'node:http';
import type { AddressInfo } from 'node:net';
import { DRAFT_BASE } from '../../src/shared/drafts.ts';
import { type DraftFiles, serveDraft, serveNoApp } from '../drafts.ts';
import { BASE, fail, json, localHost } from '../http.ts';
import { INSPECTOR_PATH } from '../inject.ts';
import type { TargetProxy } from '../proxy.ts';

/** On this machine only: the canvas has no sign-in, and it can run things. */
export const LOOPBACK = '127.0.0.1';

export const listen = (s: http.Server, port: number) =>
  new Promise<number>((resolve, reject) => {
    s.once('error', reject);
    s.listen(port, LOOPBACK, () => resolve((s.address() as AddressInfo).port));
  });

/** Shell responses can't be framed: the app (or any page) can't embed the canvas to steer clicks. */
const NO_FRAMING = { 'x-frame-options': 'DENY', 'content-security-policy': "frame-ancestors 'none'" };

/** The canvas's origin: everything goes through `routes`, unframeable. */
export function shellServer(routes: http.RequestListener): http.Server {
  const server = http.createServer((req, res) => {
    for (const [name, value] of Object.entries(NO_FRAMING)) res.setHeader(name, value);
    routes(req, res);
  });
  // Shell HMR runs on its own port in dev; nothing else upgrades on the canvas's port.
  server.on('upgrade', (_req, socket) => socket.destroy());
  return server;
}

/** A port on the host this request came in on, so a page on `localhost` stays on `localhost`. */
function originOn(req: http.IncomingMessage, port: number): string {
  const host = (req.headers.host ?? LOOPBACK).replace(/:\d+$/, '');
  return `http://${host}:${port}`;
}

const moved = (res: http.ServerResponse, location: string) => res.writeHead(302, { location }).end();

interface AppServerOptions {
  proxy: TargetProxy;
  inspector: (res: http.ServerResponse) => Promise<void>;
  /** Where drafts are served, known once it's listening. */
  draftPort: () => number;
  appPort: () => number;
  noApp?: boolean;
}

/** The app's origin: the proxied app and the inspector it loads; the canvas itself isn't served here. */
export function appServer({ proxy, inspector, draftPort, appPort, noApp }: AppServerOptions): http.Server {
  const app = http.createServer((req, res) => {
    if (!localHost(req)) return json(res, { error: 'forbidden' }, 403);
    const url = req.url ?? '/';
    if (url.split('?')[0] === INSPECTOR_PATH) {
      inspector(res).catch((err: Error) => fail(res, err));
    } else if (url.startsWith(DRAFT_BASE)) {
      moved(res, originOn(req, draftPort()) + url);
    } else if (noApp) {
      serveNoApp(res, originOn(req, appPort()), proxy.shellPort);
    } else if (url === '/__canvas' || url.startsWith(BASE)) {
      res.writeHead(404, { 'content-type': 'text/plain; charset=utf-8' }).end('The canvas is on its own port.');
    } else {
      proxy.web(req, res);
    }
  });
  app.on('upgrade', (req, socket, head) => {
    if (noApp || !localHost(req) || (req.url ?? '').startsWith(BASE)) socket.destroy();
    else proxy.upgrade(req, socket, head);
  });
  return app;
}

interface DraftServerOptions {
  drafts: DraftFiles;
  inspector: (res: http.ServerResponse) => Promise<void>;
  appPort: () => number;
  shellPort: () => number;
}

/**
 * The drafts' origin: drafts and the inspector, each draft under `draftCsp`, and nothing else. A same-origin page with
 * no such policy would let a draft's script out through it, so anything else goes to the app, as a different origin.
 */
export function draftServer({ drafts, inspector, appPort, shellPort }: DraftServerOptions): http.Server {
  const server = http.createServer((req, res) => {
    if (!localHost(req)) return json(res, { error: 'forbidden' }, 403);
    const url = req.url ?? '/';
    const appOrigin = originOn(req, appPort());
    if (url.split('?')[0] === INSPECTOR_PATH) {
      inspector(res).catch((err: Error) => fail(res, err));
    } else if (url.startsWith(DRAFT_BASE)) {
      serveDraft(drafts, url, res, appOrigin, shellPort()).catch((err: Error) => fail(res, err));
    } else {
      moved(res, appOrigin + url);
    }
  });
  server.on('upgrade', (_req, socket) => socket.destroy());
  return server;
}
