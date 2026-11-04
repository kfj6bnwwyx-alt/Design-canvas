import { type ChildProcess, spawn } from 'node:child_process';
import fs from 'node:fs/promises';
import os from 'node:os';
import path from 'node:path';
import { expect, test } from '@playwright/test';

const PORT = 4414;
const API = `http://localhost:${PORT}/__canvas/api`;

const alive = (pid: number) => {
  try {
    process.kill(pid, 0);
    return true;
  } catch {
    return false;
  }
};

let canvas: ChildProcess | undefined;
let project: string;

test.beforeEach(async () => {
  project = await fs.mkdtemp(path.join(os.tmpdir(), 'canvas-shutdown-'));
});
test.afterEach(async () => {
  canvas?.kill('SIGKILL');
  await fs.rm(project, { recursive: true, force: true });
});

for (const signal of ['SIGINT', 'SIGTERM', 'SIGHUP'] as const) {
  test(`${signal} to the canvas stops a run in progress, and what it started`, async ({ request }) => {
    const pids = path.join(project, 'pids.json');
    canvas = spawn(
      'node',
      ['bin/canvas.js', '--no-app', '--port', String(PORT), '--app-port', String(PORT + 1), '--project', project],
      { stdio: 'ignore', env: { ...process.env, CANVAS_FAKE_PIDS: pids } },
    );
    await expect
      .poll(() =>
        request.get(`${API}/claude`).then(
          (r) => r.ok(),
          () => false,
        ),
      )
      .toBe(true);

    await request.post(`${API}/claude/ask`, { data: { prompt: 'wait forever', mode: 'change' } });
    await expect
      .poll(() =>
        fs.access(pids).then(
          () => true,
          () => false,
        ),
      )
      .toBe(true);
    const running = JSON.parse(await fs.readFile(pids, 'utf8')) as number[];
    expect(running.every(alive)).toBe(true);

    canvas.kill(signal);
    await expect.poll(() => running.some(alive), { timeout: 10_000 }).toBe(false);
  });
}
