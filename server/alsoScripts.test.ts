import fs from 'node:fs/promises';
import http from 'node:http';
import type { AddressInfo } from 'node:net';
import os from 'node:os';
import path from 'node:path';
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { problemWithAlso } from './alsoArgs.ts';
import { AlsoScripts, alsoProblem } from './alsoScripts.ts';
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

  it('reads a port after the name, and checks the name without it', async () => {
    await project({ dev: 'a', api: 'b' });
    expect(await alsoProblem(dir, ['api@4000'])).toBeNull();
    expect(await alsoProblem(dir, ['db@4000'])).toContain('no script named db');
    expect(await alsoProblem(dir, ['api@70000'])).toContain('a local port from 1 to 65535');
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

describe('waiting for --also scripts', () => {
  const announces = (after: number) =>
    `node -e "setTimeout(()=>console.log('Local: http://localhost:4999/'),${after});setTimeout(()=>{},8000)"`;

  async function timed(scripts: Record<string, string>, names: string[], wait: number) {
    await project(scripts);
    const also = new AlsoScripts(dir, names);
    const from = Date.now();
    await also.start(process.env);
    await also.ready(wait);
    const took = Date.now() - from;
    const status = await also.describe();
    also.stop();
    return { took, status };
  }

  it('ends as soon as each has said where it is', async () => {
    const { took, status } = await timed({ api: announces(600) }, ['api'], 20_000);
    expect(took).toBeGreaterThanOrEqual(600);
    expect(took).toBeLessThan(10_000);
    expect(status[0].unheard).toBeUndefined();
  });

  it('gives up after the wait, and says which script had not spoken', async () => {
    const { status } = await timed({ db: 'node -e "setTimeout(()=>{},8000)"' }, ['db'], 500);
    expect(status[0]).toMatchObject({ state: 'running', unheard: true });
  });

  it('does not wait for a script that has ended, or that says it only watches files', async () => {
    const { took } = await timed(
      {
        once: 'node -e "0"',
        watch: `node -e "console.log('Watching for file changes.');setTimeout(()=>{},8000)"`,
      },
      ['once', 'watch'],
      20_000,
    );
    expect(took).toBeLessThan(10_000);
  });
});

describe('waiting for a port named for an --also script', () => {
  const quiet = (port: number, after: number) =>
    `node -e "setTimeout(()=>require('http').createServer().listen(${port}),${after});setTimeout(()=>{},8000)"`;

  it('ends as soon as the port answers, though the script says nothing', async () => {
    const port = await freePort();
    await project({ api: quiet(port, 600) });
    const also = new AlsoScripts(dir, [`api@${port}`]);
    const from = Date.now();
    await also.start(process.env);
    await also.ready(20_000);
    expect(Date.now() - from).toBeGreaterThanOrEqual(600);
    expect(Date.now() - from).toBeLessThan(10_000);
    const [status] = await also.describe();
    expect(status).toMatchObject({ script: 'api', port, state: 'running' });
    expect(status.unheard).toBeUndefined();
    also.stop();
  });

  it('does not take what the script prints for the port answering, and says so when it gives up', async () => {
    const port = await freePort();
    await project({
      api: `node -e "console.log('Local: http://localhost:${port}/');setTimeout(()=>{},8000)"`,
    });
    const said = vi.spyOn(process.stderr, 'write').mockReturnValue(true);
    const also = new AlsoScripts(dir, [`api@${port}`]);
    await also.start(process.env);
    await also.ready(1500);
    expect(said.mock.calls.join()).toContain(`nothing answered on port ${port}`);
    expect((await also.describe())[0]).toMatchObject({ port, unheard: true });
    said.mockRestore();
    also.stop();
  });

  it('with a path, waits past a connection for the path to answer', async () => {
    const port = await freePort();
    await project({
      api:
        `node -e "const from=Date.now();require('http').createServer((q,s)=>` +
        `s.writeHead(Date.now()-from<1500?503:200).end()).listen(${port});setTimeout(()=>{},8000)"`,
    });
    const also = new AlsoScripts(dir, [`api@${port}/health`]);
    const from = Date.now();
    await also.start(process.env);
    await also.ready(20_000);
    expect(Date.now() - from).toBeGreaterThanOrEqual(1500);
    const [status] = await also.describe();
    expect(status).toMatchObject({ port, path: '/health', state: 'running' });
    expect(status.unheard).toBeUndefined();
    also.stop();
  });

  it('says the path did not answer when it gives up on one', async () => {
    const port = await freePort();
    await project({
      api: `node -e "require('http').createServer((q,s)=>s.writeHead(503).end()).listen(${port});setTimeout(()=>{},8000)"`,
    });
    const said = vi.spyOn(process.stderr, 'write').mockReturnValue(true);
    const also = new AlsoScripts(dir, [`api@${port}/health`]);
    await also.start(process.env);
    await also.ready(1500);
    expect(said.mock.calls.join()).toContain(`/health on port ${port} did not answer`);
    expect((await also.describe())[0]).toMatchObject({ path: '/health', unheard: true });
    said.mockRestore();
    also.stop();
  });

  it('goes on waiting for a script that ends well, having put its server in the background', async () => {
    const port = await freePort();
    const server = http.createServer();
    await project({ db: 'node -e 0' });
    const also = new AlsoScripts(dir, [`db@${port}`]);
    await also.start(process.env);
    await vi.waitFor(async () => expect((await also.describe())[0].state).toBe('ended'), { timeout: 10_000 });
    let ready = false;
    const waiting = also.ready(20_000).then(() => {
      ready = true;
    });
    expect(ready).toBe(false);
    server.listen(port);
    await waiting;
    expect((await also.describe())[0].unheard).toBeUndefined();
    server.close();
  });

  it('stops waiting for a script that stopped with an error', async () => {
    await project({ db: 'node -e "process.exit(2)"' });
    const also = new AlsoScripts(dir, [`db@${await freePort()}`]);
    const from = Date.now();
    await also.start(process.env);
    await also.ready(20_000);
    expect(Date.now() - from).toBeLessThan(10_000);
  });
});

describe('starting the app after its --also scripts', () => {
  const PRINT = `node -e "setTimeout(()=>{},8000)"`;

  it('says it is starting while it waits, then starts the app; stopping meanwhile starts nothing', async () => {
    await project({ dev: `node -e "require('fs').writeFileSync('started','');setTimeout(()=>{},8000)"`, db: PRINT });
    const target = `http://localhost:${await freePort()}`;
    const started = () => fs.access(path.join(dir, 'started'));

    const stopped = new DevServer(dir, target, false, { also: ['db'], alsoWait: 800 });
    await stopped.start();
    expect((await stopped.status()).starting).toBe(true);
    stopped.stop();
    await new Promise((r) => setTimeout(r, 1500));
    await expect(started()).rejects.toThrow();

    const dev = new DevServer(dir, target, false, { also: ['db'], alsoWait: 500 });
    await dev.start();
    await expect(started()).rejects.toThrow();
    await vi.waitFor(started, { timeout: 8000 });
    expect((await dev.status()).also[0].unheard).toBe(true);
    dev.stop();
  });
});
