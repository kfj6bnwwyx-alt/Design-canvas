// Minimal static server for the static fixtures: node fixtures/plain-html/serve.mjs [port] [dir]
// (dir defaults to this fixture; the e2e run also serves fixtures/tailwind-html with it).

import fs from 'node:fs/promises';
import http from 'node:http';
import path from 'node:path';
import { fileURLToPath } from 'node:url';

const port = Number(process.argv[2] ?? 5500);
const dir = path.resolve(process.argv[3] ?? path.dirname(fileURLToPath(import.meta.url)));
const types = {
  '.html': 'text/html; charset=utf-8',
  '.css': 'text/css; charset=utf-8',
  '.js': 'text/javascript; charset=utf-8',
  '.ttf': 'font/ttf',
};
// A font is kept by the browser, as a site's are, and no other origin is allowed it (e2e/drafts.spec.ts).
const headers = (ext) => ({
  'content-type': types[ext] ?? 'application/octet-stream',
  ...(ext === '.ttf' && { 'cache-control': 'max-age=600' }),
});

http
  .createServer(async (req, res) => {
    const url = new URL(req.url, 'http://x');
    const rel = decodeURIComponent(url.pathname);
    const file = path.join(dir, rel.endsWith('/') ? `${rel}index.html` : rel);
    if (!file.startsWith(dir)) return res.writeHead(403).end();
    try {
      const body = await fs.readFile(file);
      // `?delay=ms` holds a response back, for a page whose script arrives late, as a dev server's can.
      const delay = Math.min(Number(url.searchParams.get('delay')) || 0, 5000);
      if (delay) await new Promise((resolve) => setTimeout(resolve, delay));
      res.writeHead(200, headers(path.extname(file))).end(body);
    } catch {
      res.writeHead(404, { 'content-type': 'text/plain' }).end('Not found');
    }
  })
  .listen(port, () => console.log(`${path.basename(dir)} fixture on http://localhost:${port}`));
