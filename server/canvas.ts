import fs from 'node:fs/promises';
import http from 'node:http';
import path from 'node:path';
import { fileURLToPath } from 'node:url';
import type { Connect } from 'vite';
import { INSPECTOR_PATH } from './inject.ts';
import { TargetProxy } from './proxy.ts';

export const BASE = '/__canvas/';

export interface CanvasOptions {
  target: string;
  port: number;
  /** Serve the shell through Vite (with HMR) and rebuild the inspector per request. */
  dev: boolean;
}

// In dev this file runs from server/, built it runs from dist/server/.
const HERE = path.dirname(fileURLToPath(import.meta.url));
const REPO = (await exists(path.join(HERE, '../package.json')))
  ? path.resolve(HERE, '..')
  : path.resolve(HERE, '../..');

const MIME: Record<string, string> = {
  '.html': 'text/html; charset=utf-8',
  '.js': 'text/javascript; charset=utf-8',
  '.css': 'text/css; charset=utf-8',
  '.svg': 'image/svg+xml',
  '.json': 'application/json',
  '.png': 'image/png',
  '.ico': 'image/x-icon',
};

/**
 * One server, one origin: `/__canvas/*` is the canvas itself (shell UI,
 * inspector script, config API); every other path is the target app.
 */
export async function startCanvas(opts: CanvasOptions): Promise<http.Server> {
  const proxy = new TargetProxy(opts.target);
  const shell = opts.dev ? await devShell() : staticShell(path.join(REPO, 'dist/shell'));
  const inspector = opts.dev ? devInspector : staticInspector(path.join(REPO, 'dist/inspector.js'));

  const server = http.createServer((req, res) => {
    const url = req.url ?? '/';
    if (url === '/__canvas') {
      res.writeHead(302, { location: BASE }).end();
    } else if (url.split('?')[0] === INSPECTOR_PATH) {
      inspector(res).catch((err: Error) => fail(res, err));
    } else if (url === `${BASE}api/config`) {
      json(res, { target: proxy.target.href });
    } else if (url.startsWith(BASE)) {
      shell(req, res, () => res.writeHead(404).end());
    } else {
      proxy.web(req, res);
    }
  });
  // Shell HMR runs on its own port in dev, so every upgrade here belongs to the target.
  server.on('upgrade', (req, socket, head) => proxy.upgrade(req, socket, head));

  await new Promise<void>((resolve, reject) => {
    server.once('error', reject);
    server.listen(opts.port, resolve);
  });
  return server;
}

async function devShell(): Promise<Connect.NextHandleFunction> {
  const { createServer } = await import('vite');
  const vite = await createServer({
    configFile: path.join(REPO, 'vite.config.ts'),
    server: { middlewareMode: true, hmr: { port: 24679 } },
  });
  return (req, res) =>
    vite.middlewares(req, res, () => {
      res.writeHead(404).end();
    });
}

function staticShell(dir: string): Connect.NextHandleFunction {
  return async (req, res) => {
    const rel = decodeURIComponent((req.url ?? '').slice(BASE.length).split('?')[0]);
    let file = path.join(dir, rel);
    if (!file.startsWith(dir)) return void res.writeHead(403).end();
    // SPA fallback: anything that isn't a file is the shell's index.html.
    if (!rel || !(await exists(file))) file = path.join(dir, 'index.html');
    try {
      const body = await fs.readFile(file);
      res.writeHead(200, { 'content-type': MIME[path.extname(file)] ?? 'application/octet-stream' });
      res.end(body);
    } catch {
      fail(res, new Error(`Shell not built. Run \`npm run build\` (looked in ${dir}).`));
    }
  };
}

async function devInspector(res: http.ServerResponse): Promise<void> {
  const { build } = await import('esbuild');
  const result = await build({
    entryPoints: [path.join(REPO, 'src/inspector/index.ts')],
    bundle: true,
    format: 'iife',
    target: 'es2020',
    write: false,
    sourcemap: 'inline',
  });
  sendScript(res, result.outputFiles[0].contents);
}

function staticInspector(file: string) {
  return async (res: http.ServerResponse) => sendScript(res, await fs.readFile(file));
}

function sendScript(res: http.ServerResponse, body: Uint8Array): void {
  res.writeHead(200, { 'content-type': MIME['.js'], 'cache-control': 'no-store' });
  res.end(body);
}

function json(res: http.ServerResponse, data: unknown): void {
  res.writeHead(200, { 'content-type': MIME['.json'], 'cache-control': 'no-store' });
  res.end(JSON.stringify(data));
}

function fail(res: http.ServerResponse, err: Error): void {
  if (!res.headersSent) res.writeHead(500, { 'content-type': 'text/plain; charset=utf-8' });
  res.end(err.message);
}

async function exists(file: string): Promise<boolean> {
  return fs.stat(file).then(
    (s) => s.isFile(),
    () => false,
  );
}
