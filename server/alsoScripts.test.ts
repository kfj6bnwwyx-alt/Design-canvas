import fs from 'node:fs/promises';
import http from 'node:http';
import type { AddressInfo } from 'node:net';
import os from 'node:os';
import path from 'node:path';
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { problemWithAlso } from './alsoArgs.ts';
import { alsoProblem } from './alsoScripts.ts';
import { DevServer } from './devServer.ts';

let dir: string;
beforeEach(async () => {
  dir = await fs.mkdtemp(path.join(os.tmpdir(), 'canvas-also-'));
});
afterEach(() => fs.rm(dir, { recursive: true, force: true }));

const project = (scripts: Record<string, string>) =>
  fs.writeFile(path.join(dir, 'package.json'), JSON.stringify({ scripts }));

async function freePort(): Promise<number> {
  const s = http.createServer();
  await new Promise<void>((r) => s.listen(0, r));
  const { port } = s.address() as AddressInfo;
  await new Promise((r) => s.close(r));
  return port;
}

const alive = (pid: number) => {
  try {
    process.kill(pid, 0);
    return true;
  } catch {
    return false;
  }
};

describe('alsoProblem', () => {
  it('has nothing to say about a script the project has', async () => {
    await project({ dev: 'a', api: 'b' });
    expect(await alsoProblem(dir, ['api'])).toBeNull();
    expect(await alsoProblem(dir, [])).toBeNull();
  });

  it('is an error for a script the project does not have, or a name that is not one', async () => {
    await project({ dev: 'a', api: 'b' });
    expect(await alsoProblem(dir, ['api', 'db'])).toContain('no script named db');
    for (const name of ['--help', '-x', 'api; rm -rf /', 'a b', '', '$(id)']) {
      expect(await alsoProblem(dir, [name])).toContain('--also takes the name of a script');
    }
  });

  it('is an error when the project has no package.json to read', async () => {
    expect(await alsoProblem(dir, ['api'])).toContain('no readable package.json');
  });

  it('is an error for a script too long to read before it runs', async () => {
    await project({ api: `node ${'a'.repeat(2100)}` });
    expect(await alsoProblem(dir, ['api'])).toContain('too long');
  });
});

describe('problemWithAlso', () => {
  const local = { project: '', noApp: false, review: false, target: new URL('http://localhost:5173') };
  it('says nothing when it is not used, whatever else is on the line', async () => {
    expect(await problemWithAlso([], { ...local, noApp: true })).toBeNull();
  });

  it('is an error with no app, with a deployed site under review, or for an app on another machine', async () => {
    expect(await problemWithAlso(['api'], { ...local, noApp: true })).toContain('--no-app');
    expect(await problemWithAlso(['api'], { ...local, review: true })).toContain('--review');
    expect(await problemWithAlso(['api'], { ...local, target: new URL('https://example.invalid') })).toContain(
      'not this machine',
    );
  });
});

describe('a script started with the app', () => {
  const statusSoon = (dev: DevServer, check: (s: Awaited<ReturnType<DevServer['status']>>) => void) =>
    vi.waitFor(async () => check(await dev.status()), { timeout: 10_000, interval: 100 });

  it('is described, with what it runs, before anything is started', async () => {
    await project({ dev: 'node app.cjs', api: 'node api.cjs', preapi: 'echo hi' });
    const dev = new DevServer(dir, `http://localhost:${await freePort()}`, false, { also: ['api'] });
    const { also } = await dev.status();
    expect(also).toEqual([
      {
        script: 'api',
        command: 'npm run api',
        runs: 'echo hi && node api.cjs',
        overriddenBy: null,
        state: 'idle',
        output: '',
      },
    ]);
  });

  it('shows nothing when the person asked for nothing, whatever package.json names', async () => {
    await project({ dev: 'node app.cjs', api: 'node api.cjs', also: 'x' });
    const dev = new DevServer(dir, `http://localhost:${await freePort()}`);
    expect((await dev.status()).also).toEqual([]);
  });

  it('starts before the app, in the same environment, and stops with it, children and all', async () => {
    const [appPort, apiPort] = [await freePort(), await freePort()];
    const pid = (name: string) => `require('fs').writeFileSync(${JSON.stringify(name)}, String(process.pid))`;
    await fs.writeFile(
      path.join(dir, 'api.cjs'),
      `${pid('api.pid')};require('http').createServer((q,s)=>s.end('api')).listen(${apiPort});` +
        `console.log('api ready at http://localhost:${apiPort}/')`,
    );
    // The app finds the API already up when it starts.
    await fs.writeFile(
      path.join(dir, 'app.cjs'),
      `${pid('app.pid')};fetch('http://localhost:${apiPort}/').then((r)=>r.text()).then((t)=>{` +
        `require('fs').writeFileSync('saw.txt', t);` +
        `require('http').createServer((q,s)=>s.end('ok')).listen(${appPort});})`,
    );
    await project({ dev: 'node app.cjs', api: 'node api.cjs' });
    const dev = new DevServer(dir, `http://localhost:${appPort}`, false, { also: ['api'] });

    await dev.start();
    await statusSoon(dev, (s) => {
      expect(s.up).toBe(true);
      expect(s.also[0]).toMatchObject({ script: 'api', state: 'running' });
    });
    expect(await fs.readFile(path.join(dir, 'saw.txt'), 'utf8')).toBe('api');
    // What it said about where it is isn't where the app is.
    const status = await dev.status();
    expect(status.shownFrom).toBeNull();
    expect(status.also[0].output).toContain(`localhost:${apiPort}`);

    const pids = await Promise.all(
      ['api.pid', 'app.pid'].map(async (f) => Number(await fs.readFile(path.join(dir, f), 'utf8'))),
    );
    expect(pids.every(alive)).toBe(true);
    dev.stop();
    await vi.waitFor(() => expect(pids.some(alive)).toBe(false), { timeout: 10_000, interval: 100 });
    expect((await dev.status()).also[0].state).toBe('idle');
  }, 30_000);

  it("never has its address taken for the app's, however it says where it is", async () => {
    const [appPort, apiPort] = [await freePort(), await freePort()];
    await fs.writeFile(
      path.join(dir, 'api.cjs'),
      `require('http').createServer((q,s)=>s.end('api')).listen(${apiPort},()=>` +
        `console.log('  Local:   http://localhost:${apiPort}/'))`,
    );
    // The app never comes up, so what the canvas would follow is only what the API said.
    await project({ dev: 'node -e "setTimeout(()=>{},20000)"', api: 'node api.cjs' });
    const dev = new DevServer(dir, `http://localhost:${appPort}`, false, { also: ['api'], grace: 0 });
    await dev.start();
    await statusSoon(dev, (s) => expect(s.also[0].output).toContain(`localhost:${apiPort}`));
    await vi.waitFor(async () => expect((await dev.status()).also[0].state).toBe('running'));
    expect(await dev.status()).toMatchObject({ up: false, shownFrom: null, notFollowed: null });
    dev.stop();
  }, 20_000);

  it('is said with its last line when it ends with an error, while the app still starts', async () => {
    const appPort = await freePort();
    await fs.writeFile(
      path.join(dir, 'app.cjs'),
      `require('http').createServer((q,s)=>s.end('ok')).listen(${appPort})`,
    );
    await project({ dev: 'node app.cjs', api: `node -e "console.error('no database'); process.exit(3)"` });
    const dev = new DevServer(dir, `http://localhost:${appPort}`, false, { also: ['api'] });
    await dev.start();
    await statusSoon(dev, (s) => {
      expect(s.up).toBe(true);
      expect(s.failed).toBe(false);
      expect(s.also[0]).toMatchObject({ state: 'failed', output: 'no database' });
    });
    dev.stop();
  }, 20_000);

  it('is never run for a name the project has not got', async () => {
    const appPort = await freePort();
    await project({ dev: 'node -e 0' });
    const dev = new DevServer(dir, `http://localhost:${appPort}`, false, { also: ['nothing'] });
    const { also } = await dev.status();
    expect(also[0].runs).toBeNull();
    await dev.start();
    await statusSoon(dev, (s) => expect(s.also[0].state).toBe('failed'));
    dev.stop();
  }, 20_000);
});
