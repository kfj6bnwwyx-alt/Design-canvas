import { spawn } from 'node:child_process';
import { once } from 'node:events';
import fs from 'node:fs';
import http from 'node:http';
import type { AddressInfo } from 'node:net';
import os from 'node:os';
import path from 'node:path';

// The example board people can open from the docs site (docs/board): the made-up shop in fixtures/example-shop, published
// with the real command. The board and its comments are kept in `canvas/` there, since `.canvas/` folders aren't in git.

const HERE = path.resolve('fixtures/example-shop');
const OUT = path.resolve('docs/board');
const TYPES: Record<string, string> = {
  '.html': 'text/html; charset=utf-8',
  '.css': 'text/css; charset=utf-8',
  '.svg': 'image/svg+xml',
};

/** The shop's pages, by name only: it's a flat folder. */
function serveShop(): http.Server {
  return http.createServer((req, res) => {
    const name = path.basename(new URL(req.url ?? '/', 'http://localhost').pathname) || 'index.html';
    const file = path.join(HERE, 'site', name);
    if (!fs.existsSync(file)) return void res.writeHead(404).end();
    res.writeHead(200, { 'Content-Type': TYPES[path.extname(name)] ?? 'application/octet-stream' });
    res.end(fs.readFileSync(file));
  });
}

async function publish(project: string, target: string) {
  const args = ['bin/canvas.js', 'publish', '--project', project, '--out', OUT, '--target', target];
  const more = ['--issues', 'kfj6bnwwyx-alt/Design-canvas', '--title', 'Kiln Street, an example', '--yes'];
  const child = spawn('node', [...args, ...more], { stdio: 'inherit' });
  const [code] = await once(child, 'close');
  if (code !== 0) throw new Error(`canvas publish ended with ${code}`);
}

const project = fs.mkdtempSync(path.join(os.tmpdir(), 'canvas-example-'));
const shop = serveShop();
try {
  fs.cpSync(path.join(HERE, 'canvas'), path.join(project, '.canvas'), { recursive: true });
  shop.listen(0, '127.0.0.1');
  await once(shop, 'listening');
  await publish(project, `http://127.0.0.1:${(shop.address() as AddressInfo).port}`);
} finally {
  shop.close();
  fs.rmSync(project, { recursive: true });
}
