import fs from 'node:fs/promises';
import type http from 'node:http';
import type { AddressInfo } from 'node:net';
import os from 'node:os';
import path from 'node:path';
import { afterAll, beforeAll, describe, expect, it } from 'vitest';
import { MAX_IMAGE } from '../../src/shared/projectImage.ts';
import { startCanvas } from '../canvas.ts';

let server: http.Server;
let origin: string;
let root: string;
let outside: string;

const PNG = Buffer.from('89504e470d0a1a0a', 'hex');

beforeAll(async () => {
  root = await fs.mkdtemp(path.join(os.tmpdir(), 'canvas-images-'));
  outside = await fs.mkdtemp(path.join(os.tmpdir(), 'canvas-images-out-'));
  await fs.writeFile(path.join(root, 'package.json'), '{}');
  await fs.mkdir(path.join(root, 'docs'));
  await fs.writeFile(path.join(root, 'docs', 'shot.png'), PNG);
  await fs.writeFile(path.join(root, 'docs', 'mark.svg'), '<svg xmlns="http://www.w3.org/2000/svg"/>');
  await fs.writeFile(path.join(root, 'docs', 'big.png'), Buffer.alloc(MAX_IMAGE + 1));
  await fs.writeFile(path.join(root, 'docs', 'notes.txt'), 'not an image');
  await fs.writeFile(path.join(root, '.env.png'), 'secret');
  await fs.writeFile(path.join(outside, 'leak.png'), PNG);
  await fs.symlink(path.join(outside, 'leak.png'), path.join(root, 'docs', 'link.png'));
  await fs.symlink(outside, path.join(root, 'linked'));
  server = await startCanvas({ target: 'http://127.0.0.1:1', port: 0, dev: false, project: root, noApp: true });
  origin = `http://localhost:${(server.address() as AddressInfo).port}`;
});

afterAll(async () => {
  server.close();
  await fs.rm(root, { recursive: true, force: true, maxRetries: 5, retryDelay: 50 });
  await fs.rm(outside, { recursive: true, force: true, maxRetries: 5, retryDelay: 50 });
});

const get = (file: string, headers: Record<string, string> = {}) =>
  fetch(`${origin}/__canvas/api/project-image?path=${encodeURIComponent(file)}`, { headers });

describe('the project image route', () => {
  it('serves an image under the project, as an image that can do nothing else', async () => {
    const res = await get('docs/shot.png');
    expect(res.status).toBe(200);
    expect(res.headers.get('content-type')).toBe('image/png');
    expect(res.headers.get('x-content-type-options')).toBe('nosniff');
    expect(res.headers.get('content-security-policy')).toMatch(/^sandbox/);
    expect(Buffer.from(await res.arrayBuffer())).toEqual(PNG);
    expect((await get('./docs/mark.svg')).headers.get('content-type')).toBe('image/svg+xml');
  });

  it('refuses what is not an image of the project, whatever the path says', async () => {
    for (const bad of ['docs/notes.txt', '../x.png', 'docs/../../x.png', '.env.png', 'package.json', '']) {
      expect((await get(bad)).status, bad).toBe(400);
    }
    expect((await get('docs/nothing.png')).status).toBe(404);
  });

  it('follows no link, at the file or on the way to it', async () => {
    expect((await get('docs/link.png')).status).toBe(404);
    expect((await get('linked/leak.png')).status).toBe(404);
  });

  it('serves no image over the size it allows', async () => {
    expect((await get('docs/big.png')).status).toBe(413);
  });

  it('is not for the app’s own pages, which are the same site, nor another site', async () => {
    expect((await get('docs/shot.png', { 'sec-fetch-site': 'same-site' })).status).toBe(403);
    expect((await get('docs/shot.png', { 'sec-fetch-site': 'cross-site', 'sec-fetch-dest': 'image' })).status).toBe(
      403,
    );
    expect((await get('docs/shot.png', { origin: 'http://evil.test' })).status).toBe(403);
    expect((await get('docs/shot.png', { 'sec-fetch-site': 'same-origin' })).status).toBe(200);
  });

  it('answers only GET', async () => {
    const res = await fetch(`${origin}/__canvas/api/project-image?path=docs/shot.png`, {
      method: 'POST',
      headers: { origin },
    });
    expect(res.status).toBe(404);
  });
});
