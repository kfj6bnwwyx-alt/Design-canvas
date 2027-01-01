import http from 'node:http';
import https from 'node:https';
import net from 'node:net';
import type { NotFollowed } from '../src/shared/appStatus.ts';
import { connectionOf } from './appAddress.ts';
import { type Announced, candidatesFor } from './devAddress.ts';

/** The addresses worth trying for what a script announced, and the first one passed over, with why. */
export function sortOut(found: Announced[], target: URL, ownPorts: readonly number[]) {
  const urls: URL[] = [];
  let notFollowed: NotFollowed | null = null;
  for (const one of found) {
    const candidates = candidatesFor(one, target);
    if ('elsewhere' in candidates) notFollowed ??= { address: candidates.elsewhere, why: 'protocol' };
    else
      for (const url of candidates.urls) {
        if (ownPorts.includes(Number(url.port))) notFollowed ??= { address: url.href, why: 'canvas' };
        else urls.push(url);
      }
  }
  return { urls, notFollowed };
}

const PROBE_TIMEOUT = 500;
/** How long a page check waits for an answer unless told otherwise. */
const PAGE_TIMEOUT = 2000;

/** Whether anything answers on the address's port: a connection, nothing sent. */
export function answers(url: URL): Promise<boolean> {
  const { hostname, port } = connectionOf(url);
  return new Promise((resolve) => {
    const socket = net.connect({ host: hostname, port: Number(port), timeout: PROBE_TIMEOUT });
    const done = (up: boolean) => {
      socket.destroy();
      resolve(up);
    };
    socket.once('connect', () => done(true));
    socket.once('timeout', () => done(false));
    socket.once('error', () => done(false));
  });
}

/** Whether `url` answers a browser's request for a page with HTML or a redirect. Only ever asked of this machine. */
export function servesPage(url: URL, timeout = PAGE_TIMEOUT): Promise<boolean> {
  const agent = url.protocol === 'https:' ? https : http;
  return new Promise((resolve) => {
    const req = agent.request(
      { ...connectionOf(url), path: url.pathname + url.search, headers: { host: url.host, accept: 'text/html' } },
      (res) => {
        const status = res.statusCode ?? 500;
        const html = String(res.headers['content-type'] ?? '').includes('text/html');
        res.destroy();
        resolve((status >= 300 && status < 400) || (status < 300 && html));
      },
    );
    req.setTimeout(timeout, () => req.destroy());
    req.once('error', () => resolve(false));
    req.end();
  });
}
