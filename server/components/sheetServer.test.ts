import fs from 'node:fs/promises';
import http from 'node:http';
import type { AddressInfo } from 'node:net';
import path from 'node:path';
import { createServer } from 'vite';
import { afterEach, describe, expect, it } from 'vitest';
import { appFetcher } from '../publish/appFetch.ts';
import { removeProject, writeProject } from './project.testing.ts';
import { whyNotServed } from './sheetServer.ts';

const ends: (() => Promise<unknown>)[] = [];
afterEach(async () => {
  for (const end of ends.splice(0).reverse()) await end();
});

async function project(files: Record<string, string> = {}) {
  const root = await writeProject({ 'package.json': '{"name":"shop"}', 'index.html': '<p>shop</p>', ...files });
  ends.push(() => removeProject(root));
  return root;
}
async function vite(root: string, base = '/', allow = [root]) {
  const server = await createServer({
    root,
    base,
    configFile: false,
    logLevel: 'silent',
    server: { host: '127.0.0.1', port: 0, ws: false, fs: { allow } },
  });
  await server.listen();
  ends.push(() => server.close());
  return new URL(server.resolvedUrls?.local[0] ?? '').origin;
}
async function plain(answer: http.RequestListener) {
  const server = http.createServer(answer);
  await new Promise<void>((done) => server.listen(0, '127.0.0.1', done));
  ends.push(() => new Promise((done) => server.close(done)));
  return `http://127.0.0.1:${(server.address() as AddressInfo).port}`;
}
const why = (root: string, origin: string, base = '/') => whyNotServed(root, base, origin, appFetcher(1024 * 1024));
const another = { why: expect.stringContaining('isn’t this project’s own Vite dev server') };

describe('whether the app serves the project', () => {
  it('is so for its own Vite, wherever it serves it', async () => {
    const root = await project();
    expect(await why(root, await vite(root))).toBeNull();
    expect(await why(root, await vite(root, '/shop/'), '/shop/')).toBeNull();
  });

  it('isn’t for another project’s, nor for a copy of this one', async () => {
    const root = await project();
    expect(await why(root, await vite(await project({ 'package.json': '{"name":"other"}' })))).toEqual(another);
    expect(await why(root, await vite(await project()))).toEqual(another);
  });

  it('is said not to serve the folder where its own settings keep it from it', async () => {
    const root = await project({ 'src/main.ts': '' });
    const closed = { why: expect.stringContaining('doesn’t serve this project’s folder') };
    expect(await why(root, await vite(root, '/', [path.join(root, 'src')]))).toEqual(closed);
  });

  it('isn’t for a server that isn’t Vite, whatever files it gives', async () => {
    const root = await project();
    const files = await plain(async (req, res) => {
      const text = await fs.readFile(path.join(root, req.url ?? ''), 'utf8').catch(() => null);
      res.writeHead(text === null ? 404 : 200).end(text ?? '');
    });
    expect(await why(root, files)).toEqual(another);
    const page = await plain((_req, res) => res.writeHead(200, { 'content-type': 'text/html' }).end('<p>app</p>'));
    expect(await why(root, page)).toEqual(another);
  });

  it('can’t be told while the app doesn’t answer, which may be otherwise soon', async () => {
    const root = await project();
    expect(await why(root, 'http://127.0.0.1:1')).toEqual({
      why: expect.stringContaining('couldn’t ask'),
      again: true,
    });
  });
});
