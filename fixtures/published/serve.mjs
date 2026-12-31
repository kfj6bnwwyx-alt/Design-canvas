// The published board's e2e setup (e2e/publish.spec.ts): publishes this fixture's board with the real command, three
// ways, into a temporary folder, then serves the boards and the fixture site. Run from the canvas's folder, after
// `npm run build`: node fixtures/published/serve.mjs
//
// The boards are at http://pages.example:4440/{board,pictures,same}/ and the site at http://site.example:4441/; the
// test browser maps both names to this machine. `--site` must be an address anyone can reach, so the publisher refuses
// loopback ones: it's given these names, and reaches them through this server acting as its HTTP proxy
// (NODE_USE_ENV_PROXY), so its own check of whether each page may be framed runs for real.
//
// - board:    --site http://site.example:4441, another origin than the board's: live screens that run as themselves.
// - pictures: --target http://localhost:4441: every page of the site as a picture, with its elements recorded.
// - unsent:   as pictures, with --unsent-edits: the edits in tracked-edits.json that were never sent, shown on them.
// - private:  a project of its own (fixtures/published/private), whose page and draft have what is marked private.
// - apex.html on site.example redirects to www.site.example, which the published board frames and hears.
// - same:     --site http://pages.example:4440/app, the board's own origin, as a GitHub Pages project site would be.

import { execFile } from 'node:child_process';
import fs from 'node:fs';
import http from 'node:http';
import net from 'node:net';
import os from 'node:os';
import path from 'node:path';
import { promisify } from 'node:util';

const BOARD_PORT = 4440;
const SITE_PORT = 4441;
const HERE = path.resolve('fixtures/published');
const SITE = path.join(HERE, 'site');
// One folder, emptied at the start: the run may end with the process killed, before it can clean up.
const TEMP = path.join(os.tmpdir(), 'canvas-published-e2e');
const PROJECT = path.join(TEMP, 'project');
const PRIVATE_PROJECT = path.join(TEMP, 'private-project');
const OUT = path.join(TEMP, 'out');
const TYPES = {
  '.html': 'text/html; charset=utf-8',
  '.js': 'text/javascript; charset=utf-8',
  '.css': 'text/css; charset=utf-8',
  '.json': 'application/json',
  '.png': 'image/png',
  '.svg': 'image/svg+xml',
};

let ready = false;

/** A file under `root`, or null when it's not there or not under it. */
function fileIn(root, rel) {
  const file = path.join(root, rel.endsWith('/') ? `${rel}index.html` : rel);
  if (!file.startsWith(root + path.sep)) return null;
  return fs.existsSync(file) && fs.statSync(file).isFile() ? file : null;
}

/** Where a request goes: by the port it was for, whether it came straight or, from the publisher, through the proxy. */
function route(url) {
  const rel = decodeURIComponent(url.pathname);
  if (rel === '/__ready') return { status: ready ? 200 : 503 };
  if (url.port === String(BOARD_PORT)) {
    if (rel.startsWith('/app/')) return { file: fileIn(SITE, rel.slice('/app'.length)) };
    if (/^\/\w+$/.test(rel)) return { redirect: `${rel}/` };
    return { file: fileIn(OUT, rel) };
  }
  // A page that sends its frame to another site, which a board must not hear from.
  // A page the apex host sends to its www variant, the same site on another origin: the board must frame the www one.
  if (rel === '/apex.html' && url.hostname === 'site.example')
    return { redirect: `http://www.site.example:${SITE_PORT}/apex.html` };
  if (rel === '/moved.html') return { redirect: `http://other.example:${SITE_PORT}/forged.html` };
  return { file: fileIn(SITE, rel) };
}

function handle(req, res) {
  // Through the proxy the request names the whole address; otherwise the Host header says where it was for.
  const url = new URL(req.url, `http://${req.headers.host}`);
  const to = route(url);
  if (to.status) return res.writeHead(to.status).end();
  if (to.redirect) return res.writeHead(302, { location: to.redirect }).end();
  if (!to.file) return res.writeHead(404, { 'content-type': 'text/plain' }).end('Not found');
  const type = TYPES[path.extname(to.file)] ?? 'application/octet-stream';
  res.writeHead(200, { 'content-type': type, 'cache-control': 'no-store' }).end(fs.readFileSync(to.file));
}

/** The publisher's proxy may ask for a tunnel: to this machine, at the port asked for, and only these two. */
function tunnel(req, client, head) {
  const port = Number(req.url.split(':').pop());
  if (port !== BOARD_PORT && port !== SITE_PORT) return client.end('HTTP/1.1 403 Forbidden\r\n\r\n');
  const upstream = net.connect(port, '127.0.0.1', () => {
    client.write('HTTP/1.1 200 Connection Established\r\n\r\n');
    upstream.write(head);
    upstream.pipe(client);
    client.pipe(upstream);
  });
  upstream.on('error', () => client.destroy());
  client.on('error', () => upstream.destroy());
}

const run = promisify(execFile);
const PROXIED = {
  ...process.env,
  HTTP_PROXY: `http://127.0.0.1:${SITE_PORT}`,
  NODE_USE_ENV_PROXY: '1',
  NO_PROXY: 'localhost,127.0.0.1',
};

async function publish(name, args, env = process.env, project = PROJECT) {
  const out = path.join(OUT, name);
  const all = ['bin/canvas.js', 'publish', '--project', project, '--out', out, '--issues', 'someone/project'];
  const { stdout } = await run('node', [...all, '--title', `Published ${name}`, '--yes', ...args], { env });
  console.log(`--- published ${name}\n${stdout}`);
  fs.writeFileSync(path.join(OUT, `${name}.log`), stdout);
}

function cleanUp() {
  fs.rmSync(TEMP, { recursive: true, force: true });
  process.exit(0);
}
process.on('SIGTERM', cleanUp);
process.on('SIGINT', cleanUp);

fs.rmSync(TEMP, { recursive: true, force: true });
fs.cpSync(path.join(HERE, 'canvas'), path.join(PROJECT, '.canvas'), { recursive: true });
fs.cpSync(path.join(HERE, 'private'), path.join(PRIVATE_PROJECT, '.canvas'), { recursive: true });
const server = http.createServer(handle);
await new Promise((resolve) => server.listen(BOARD_PORT, resolve));
const site = http.createServer(handle).on('connect', tunnel);
await new Promise((resolve) => site.listen(SITE_PORT, resolve));

try {
  await publish('board', ['--site', `http://site.example:${SITE_PORT}`], PROXIED);
  await publish('pictures', ['--target', `http://localhost:${SITE_PORT}`]);
  await publish('unsent', ['--target', `http://localhost:${SITE_PORT}`, '--unsent-edits']);
  await publish('same', ['--site', `http://pages.example:${BOARD_PORT}/app`], PROXIED);
  await publish('private', ['--target', `http://localhost:${SITE_PORT}`], process.env, PRIVATE_PROJECT);
  ready = true;
  console.log(`Published boards on http://pages.example:${BOARD_PORT}/ (from ${OUT})`);
} catch (err) {
  console.error(err.stderr || err.message);
  cleanUp();
}
