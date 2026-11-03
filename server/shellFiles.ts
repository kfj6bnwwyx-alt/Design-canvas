import fs from 'node:fs/promises';
import type http from 'node:http';
import path from 'node:path';
import { fileURLToPath } from 'node:url';
import type { Connect } from 'vite';
import { BASE, fail } from './http.ts';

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

/** What the canvas serves of itself: the shell UI, and the inspector script injected into the app. */
export async function shellAssets(dev: boolean) {
  return dev
    ? { shell: await devShell(), inspector: devInspector }
    : {
        shell: staticShell(path.join(REPO, 'dist/shell')),
        inspector: staticInspector(path.join(REPO, 'dist/inspector.js')),
      };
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

async function exists(file: string): Promise<boolean> {
  return fs.stat(file).then(
    (s) => s.isFile(),
    () => false,
  );
}
