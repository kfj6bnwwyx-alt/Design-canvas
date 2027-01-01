import fs from 'node:fs/promises';
import type { AddressInfo } from 'node:net';
import path from 'node:path';
import { afterEach, beforeEach, expect, it, vi } from 'vitest';
import { startCanvas } from './canvas.ts';
import { removeProject, writeProject } from './components/project.testing.ts';
import * as detect from './detect.ts';
import { fetchAsPage } from './fetchAsPage.ts';

vi.mock('./detect.ts', { spy: true });

const TMP = `.3f2b8c1e-9d4a-4f6b-8a1c-0123456789ab.tmp`;
let root: string;
let server: Awaited<ReturnType<typeof startCanvas>> | undefined;
let port: number;

beforeEach(async () => {
  root = await writeProject({
    'package.json': '{}',
    [`.canvas/board.json${TMP}`]: '{"half',
    [`.canvas/docs/brief.md${TMP}`]: '# Half',
    '.canvas/docs/plan.md': '# Plan',
  });
  await Promise.all(
    [`board.json${TMP}`, `docs/brief.md${TMP}`].map((f) => fs.utimes(path.join(root, '.canvas', f), 0, 0)),
  );
  server = await startCanvas({ target: 'http://127.0.0.1:1', port: 0, dev: false, project: root });
  port = (server.address() as AddressInfo).port;
});
afterEach(async () => {
  await server?.close();
  await removeProject(root);
});

const get = (route: string) => fetchAsPage(`http://localhost:${port}/__canvas/api/${route}`).then((res) => res.json());

it('starts by taking away what a canvas that went down was writing, and shows none of it', async () => {
  const names = await fs.readdir(path.join(root, '.canvas'), { recursive: true });
  expect(names.filter((name) => name.endsWith('.tmp'))).toEqual([]);
  expect((await get('docs')).docs).toEqual([expect.objectContaining({ slug: 'plan' })]);
});

it('goes through the project one time after another, however many ask of it at once', async () => {
  const found = await get('project');
  let going = 0;
  let most = 0;
  vi.mocked(detect.detectProject).mockImplementation(async () => {
    most = Math.max(most, ++going);
    await new Promise((done) => setTimeout(done, 30));
    going--;
    return found;
  });
  const answers = await Promise.all(Array.from({ length: 40 }, () => get('project')));
  expect(most).toBe(1);
  expect(answers).toEqual(Array(40).fill(found));
});
