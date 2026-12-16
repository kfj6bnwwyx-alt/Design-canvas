import fs from 'node:fs/promises';
import type http from 'node:http';
import path from 'node:path';
import { fileURLToPath } from 'node:url';
import type { Connect } from 'vite';
import { isFile } from './detect/files.ts';
import { BASE, fail } from './http.ts';
import { type ReaderScript, readerScript } from './snapshotPage.ts';

// In dev this file runs from server/, built it runs from dist/server/.
const HERE = path.dirname(fileURLToPath(import.meta.url));
const REPO = (await isFile(path.join(HERE, '../package.json')))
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

/** What the canvas serves of itself: the shell UI, and the scripts injected into the app (the inspector, and the early one before the page's). */
export async function shellAssets(dev: boolean) {
  return dev
    ? {
        shell: await devShell(),
        inspector: devScript('src/inspector/index.ts'),
        early: devScript('src/inspector/early.ts'),
        reader: devReader('src/inspector/view.ts'),
      }
    : {
        shell: staticShell(path.join(REPO, 'dist/shell')),
        inspector: staticInspector(path.join(REPO, 'dist/inspector.js')),
        early: staticInspector(path.join(REPO, 'dist/inspector-early.js')),
        reader: staticReader(path.join(REPO, 'dist/inspector-view.js')),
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

/** A URL's path as text, or null for one that isn't properly encoded. */
function decoded(raw: string): string | null {
  try {
    return decodeURIComponent(raw);
  } catch {
    return null;
  }
}

function staticShell(dir: string): Connect.NextHandleFunction {
  return async (req, res) => {
    const rel = decoded((req.url ?? '').slice(BASE.length).split('?')[0]);
    if (rel === null) return void res.writeHead(400).end();
    let file = path.join(dir, rel);
    if (file !== dir && !file.startsWith(dir + path.sep)) return void res.writeHead(403).end();
    // SPA fallback: anything that isn't a file is the shell's index.html.
    if (!rel || !(await isFile(file))) file = path.join(dir, 'index.html');
    try {
      const body = await fs.readFile(file);
      res.writeHead(200, { 'content-type': MIME[path.extname(file)] ?? 'application/octet-stream' });
      res.end(body);
    } catch {
      fail(res, new Error(`Shell not built. Run \`npm run build\` (looked in ${dir}).`));
    }
  };
}

/** A script built afresh on every request, in dev. */
const devScript =
  (entry: string) =>
  async (res: http.ServerResponse): Promise<void> => {
    sendScript(res, await buildScript(entry));
  };

async function buildScript(entry: string): Promise<Uint8Array> {
  const { build } = await import('esbuild');
  const result = await build({
    entryPoints: [path.join(REPO, entry)],
    bundle: true,
    format: 'iife',
    target: 'es2020',
    write: false,
    sourcemap: 'inline',
    // The inspector's timers are the browser's own, which the frame hold doesn't hear as the page's.
    inject: entry.endsWith('early.ts') ? [] : [path.join(REPO, 'src/inspector/ownTimers.ts')],
  });
  return result.outputFiles[0].contents;
}

/** The inspector that reads, built afresh each time in dev, as an inline script. */
const devReader = (entry: string) => async (): Promise<ReaderScript | null> =>
  readerScript(new TextDecoder().decode(await buildScript(entry)));

/** The inspector that reads from its built file, made an inline script and hashed once for each version of the file. */
function staticReader(file: string): () => Promise<ReaderScript | null> {
  let made: { stamp: number; script: ReaderScript | null } | null = null;
  return async () => {
    const stamp = (await fs.stat(file)).mtimeMs;
    if (made?.stamp !== stamp) made = { stamp, script: readerScript(await fs.readFile(file, 'utf8')) };
    return made.script;
  };
}

function staticInspector(file: string) {
  return async (res: http.ServerResponse) => sendScript(res, await fs.readFile(file));
}

function sendScript(res: http.ServerResponse, body: Uint8Array): void {
  res.writeHead(200, { 'content-type': MIME['.js'], 'cache-control': 'no-store' });
  res.end(body);
}
