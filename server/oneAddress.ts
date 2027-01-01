import type http from 'node:http';
import net from 'node:net';
import type { Connect } from 'vite';
import { LOOPBACK } from './canvas/servers.ts';

/** How long the other `localhost` has to answer, on this machine. */
const LIMIT = 300;

/**
 * Whether something listens at this port of `::1`. The canvas is on 127.0.0.1 alone, and a browser tries `::1` first for
 * `localhost`, so what is there is what `localhost` would open.
 */
const isTaken = (port: number): Promise<boolean> =>
  new Promise((resolve) => {
    const socket = net.connect({ host: '::1', port, timeout: LIMIT });
    const done = (up: boolean) => {
      socket.destroy();
      resolve(up);
    };
    socket.once('connect', () => done(true));
    socket.once('timeout', () => done(false));
    socket.once('error', () => done(false));
  });

/** A browser opening the page, not a script of its or a program that asks whether the canvas is there. */
const opensPage = (req: http.IncomingMessage) => req.method === 'GET' && !!req.headers.accept?.includes('text/html');

/**
 * The shell, at the one address the canvas prints: `127.0.0.1` and `localhost` are two origins, and what a browser keeps
 * for one (its key, panels, settings) the other doesn't have.
 */
export function oneAddress(shell: Connect.NextHandleFunction): Connect.NextHandleFunction {
  return async (req, res, next) => {
    const port = req.socket.localPort;
    const byNumber = port !== undefined && req.headers.host === `${LOOPBACK}:${port}`;
    if (!byNumber || !opensPage(req) || (await isTaken(port))) return shell(req, res, next);
    res.writeHead(302, { location: `http://localhost:${port}${req.url ?? '/'}`, 'cache-control': 'no-store' }).end();
  };
}
