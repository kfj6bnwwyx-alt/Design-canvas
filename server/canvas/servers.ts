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

interface AppServerOptions {
  proxy: TargetProxy;
  drafts: DraftFiles;
  inspector: (res: http.ServerResponse) => Promise<void>;
  noApp?: boolean;
}

/** The app's origin: the proxied app and the inspector it loads; the canvas itself isn't served here. */
export function appServer({ proxy, drafts, inspector, noApp }: AppServerOptions): http.Server {
  const app = http.createServer((req, res) => {
    if (!localHost(req)) return json(res, { error: 'forbidden' }, 403);
    const url = req.url ?? '/';
    if (url.split('?')[0] === INSPECTOR_PATH) {
      inspector(res).catch((err: Error) => fail(res, err));
    } else if (url.startsWith(DRAFT_BASE)) {
      serveDraft(drafts, url, res, proxy.shellPort).catch((err: Error) => fail(res, err));
    } else if (noApp) {
      serveNoApp(res, proxy.shellPort);
    } else if (url === '/__canvas' || url.startsWith(BASE)) {
      res.writeHead(404, { 'content-type': 'text/plain; charset=utf-8' }).end('The canvas is on its own port.');
    } else {
      proxy.web(req, res);
    }
  });
  app.on('upgrade', (req, socket, head) => {
    if (!localHost(req) || (req.url ?? '').startsWith(BASE)) socket.destroy();
    else proxy.upgrade(req, socket, head);
  });
  return app;
}
