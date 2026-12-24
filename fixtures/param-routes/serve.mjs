// An app with a param route, for e2e/paramRoutes.spec.ts: node fixtures/param-routes/serve.mjs [port]
// Every /orders/<n> is one page, order.html, whose script draws that order; /orders/new is a page of its own.
// Nothing reloads the pages when style.css changes, as with fixtures/static-edit.

import fs from 'node:fs/promises';
import http from 'node:http';
import path from 'node:path';
import { fileURLToPath } from 'node:url';

const port = Number(process.argv[2] ?? 5210);
const dir = path.dirname(fileURLToPath(import.meta.url));

/** The file for an address, and its type. */
function fileFor(pathname) {
  if (/^\/orders\/\d+$/.test(pathname)) return ['order.html', 'text/html; charset=utf-8'];
  if (pathname === '/' || pathname === '/orders/new') return ['new.html', 'text/html; charset=utf-8'];
  return pathname === '/style.css' ? ['style.css', 'text/css; charset=utf-8'] : null;
}

http
  .createServer(async (req, res) => {
    const found = fileFor(new URL(req.url, 'http://x').pathname);
    if (!found) return res.writeHead(404, { 'content-type': 'text/plain' }).end('Not found');
    const body = await fs.readFile(path.join(dir, found[0]));
    res.writeHead(200, { 'content-type': found[1] }).end(body);
  })
  .listen(port, () => console.log(`param-routes fixture on http://localhost:${port}`));
