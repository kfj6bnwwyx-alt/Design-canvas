import fs from 'node:fs/promises';
import os from 'node:os';
import path from 'node:path';
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { ClaudeProcess, type RunEnd } from './process.ts';

let root: string;

const alive = (pid: number) => {
  try {
    process.kill(pid, 0);
    return true;
  } catch {
    return false;
  }
};

/** A command that runs this script; `pids` says what it and anything it starts are running as. */
async function command(script: string) {
  const bin = path.join(root, 'bin.mjs');
  await fs.writeFile(
    bin,
    `#!/usr/bin/env node
import { spawn } from 'node:child_process';
import { writeFileSync } from 'node:fs';
const pids = (...more) => writeFileSync(${JSON.stringify(path.join(root, 'pids'))}, JSON.stringify([process.pid, ...more]));
${script}`,
  );
  await fs.chmod(bin, 0o755);
  return bin;
}

function start(bin: string, prompt = 'hi') {
  const ended = vi.fn<(end: RunEnd) => void>();
  const events = vi.fn();
  const run = new ClaudeProcess({ bin, args: [], cwd: root, env: process.env, prompt }, events, ended);
  return { run, ended, events };
}

const readPids = () =>
  vi.waitFor(async () => JSON.parse(await fs.readFile(path.join(root, 'pids'), 'utf8')) as number[]);

beforeEach(async () => {
  root = await fs.mkdtemp(path.join(os.tmpdir(), 'canvas-process-'));
});
afterEach(() => fs.rm(root, { recursive: true, force: true }));

describe('ClaudeProcess', () => {
  it('says how many tokens it took, over every result it gave', async () => {
    const result = `console.log(JSON.stringify({ type: 'result', usage: { input_tokens: 10, output_tokens: 3 } }));`;
    const { ended } = start(await command(result + result));
    await vi.waitFor(() => expect(ended).toHaveBeenCalled());
    expect(ended.mock.calls[0][0]).toMatchObject({ ok: true, tokens: { in: 20, cached: 0, out: 6 } });
    const without = start(await command(`console.log(JSON.stringify({ type: 'result' }));`));
    await vi.waitFor(() => expect(without.ended).toHaveBeenCalled());
    expect(without.ended.mock.calls[0][0].tokens).toBeUndefined();
  });

  it('stops what the run started, too', async () => {
    const { run, ended } = start(
      await command(
        `const c = spawn('sleep', ['300'], { stdio: 'ignore' }); pids(c.pid); setInterval(() => {}, 1000);`,
      ),
    );
    const running = await readPids();
    expect(running.every(alive)).toBe(true);
    run.stop();
    await vi.waitFor(() => expect(running.some(alive)).toBe(false));
    await vi.waitFor(() => expect(ended).toHaveBeenCalled());
  });

  it("makes a run stop that won't", async () => {
    vi.useFakeTimers({ toFake: ['setTimeout', 'clearTimeout'] });
    try {
      const { run } = start(await command(`process.on('SIGTERM', () => {}); pids(); setInterval(() => {}, 1000);`));
      vi.useRealTimers();
      const [pid] = await readPids();
      vi.useFakeTimers({ toFake: ['setTimeout', 'clearTimeout'] });
      run.stop();
      await vi.advanceTimersByTimeAsync(5000);
      vi.useRealTimers();
      await vi.waitFor(() => expect(alive(pid)).toBe(false));
    } finally {
      vi.useRealTimers();
    }
  });

  it("ends a run that's gone even if something it left holds its output open", async () => {
    const { ended } = start(
      await command(`spawn('sleep', ['5'], { stdio: 'inherit', detached: true }).unref(); process.exit(0);`),
    );
    await vi.waitFor(() => expect(ended).toHaveBeenCalledWith(expect.objectContaining({ ok: true })), {
      timeout: 4000,
    });
  });

  it('survives a command that is gone before it takes its prompt', async () => {
    const { ended } = start(path.join(root, 'nope'), 'x'.repeat(1_000_000));
    await vi.waitFor(() => expect(ended).toHaveBeenCalledWith(expect.objectContaining({ ok: false })));
  });
});

describe('stopping something that ignores it', () => {
  it('still takes a child that ignores SIGTERM after the command itself has gone', async () => {
    const dir = await fs.mkdtemp(path.join(os.tmpdir(), 'canvas-stubborn-'));
    const pidFile = path.join(dir, 'pid');
    const child = `process.on('SIGTERM',()=>{});require('fs').writeFileSync(${JSON.stringify(pidFile)},String(process.pid));setInterval(()=>{},1000)`;
    const script = `require('child_process').spawn(process.execPath,['-e',${JSON.stringify(child)}],{stdio:'ignore'});setInterval(()=>{},1000)`;
    const run = new ClaudeProcess(
      { bin: process.execPath, args: ['-e', script], cwd: dir, env: process.env, prompt: '' },
      () => {},
      () => {},
    );
    await vi.waitFor(() => fs.access(pidFile), { timeout: 5000 });
    const pid = Number(await fs.readFile(pidFile, 'utf8'));
    run.stop();
    expect(alive(pid)).toBe(true);
    await vi.waitFor(() => expect(alive(pid)).toBe(false), { timeout: 8000, interval: 200 });
    await fs.rm(dir, { recursive: true, force: true });
  }, 12_000);
});
