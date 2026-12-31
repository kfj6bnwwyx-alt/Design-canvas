/** The processes and addresses `testPack.ts` and `testStorybook.ts` work with. */
import { type ChildProcess, spawn } from 'node:child_process';
import { once } from 'node:events';
import fs from 'node:fs/promises';
import http from 'node:http';
import net from 'node:net';
import path from 'node:path';

export type Env = Record<string, string | undefined>;
interface Where {
  cwd: string;
  env: Env;
}

/** The longest an install or a start may take. */
const LIMIT = 300_000;
/** The owner's own canvas and app. */
const KEPT_FREE = new Set([4321, 4400, 4401, 4402]);

/** Each child leads a group of its own, so that stopping it stops what it started (`npx` starts the canvas). */
const running = new Set<ChildProcess>();
/** Once everything is being stopped, so that nothing is started behind it. */
let stopped = false;

function start(command: string, args: string[], { cwd, env }: Where): ChildProcess {
  if (stopped) throw new Error(`Stopping: ${command} wasn't started.`);
  const child = spawn(command, args, { cwd, env, stdio: ['ignore', 'pipe', 'pipe'], detached: true });
  running.add(child);
  child.on('close', () => running.delete(child));
  // One that couldn't be spawned says so here; with nobody listening that would end the script before it cleaned up.
  child.on('error', () => {});
  return child;
}

/** Not `once(child, 'close')`, which also rejects on 'error', for whoever isn't waiting on it yet. */
const closing = (child: ChildProcess) => new Promise<void>((done) => child.once('close', () => done()));

function kill(child: ChildProcess, signal: NodeJS.Signals = 'SIGTERM'): void {
  if (child.pid === undefined || !running.has(child)) return;
  try {
    process.kill(-child.pid, signal);
  } catch {
    // It has ended already.
  }
}

export const stopAll = () => {
  stopped = true;
  for (const child of running) kill(child);
};

/** What a command printed, or an error with all of it. */
export async function run(command: string, args: string[], where: Where): Promise<string> {
  const child = start(command, args, where);
  let out = '';
  let err = '';
  child.stdout?.on('data', (c) => {
    out += c;
  });
  child.stderr?.on('data', (c) => {
    err += c;
  });
  const limit = setTimeout(() => kill(child), LIMIT);
  try {
    const [code] = await once(child, 'close');
    if (code !== 0) throw new Error(`${command} ${args.join(' ')} ended with ${code}\n${out}\n${err}`);
    return out;
  } finally {
    clearTimeout(limit);
  }
}

/**
 * A program that goes on running, once it has printed `up`. It's stopped, and this fails with what it printed, when it
 * ends first or says nothing of the sort within `limit`.
 */
export async function startUntil(command: string, args: string[], where: Where, up: RegExp, limit = LIMIT) {
  const child = start(command, args, where);
  const closed = closing(child);
  let out = '';
  await new Promise<void>((resolve, reject) => {
    const fail = (why: string) => {
      kill(child);
      reject(new Error(`${command} ${args.join(' ')} ${why}\n${out}`));
    };
    const timer = setTimeout(() => fail(`never said it was up, in ${limit / 1000} s`), limit);
    const hear = (chunk: Buffer) => {
      out += chunk;
      if (!up.test(out)) return;
      clearTimeout(timer);
      resolve();
    };
    child.stdout?.on('data', hear);
    child.stderr?.on('data', hear);
    child.on('error', (err) => {
      clearTimeout(timer);
      reject(new Error(`${command} ${args.join(' ')} couldn't be started: ${err.message}`));
    });
    child.on('close', () => {
      clearTimeout(timer);
      reject(new Error(`${command} ${args.join(' ')} stopped\n${out}`));
    });
  });
  return {
    /** All it has printed. */
    said: () => out,
    async stop() {
      kill(child);
      await closed;
    },
  };
}

/** A canvas that has said where it is, so it's listening. */
export const startCanvas = (command: string, args: string[], where: Where) =>
  startUntil(command, args, where, /^ {2}MCP +http/m);

/** `stopAll`, waiting for them to end, so that none still writes in a folder about to be removed. */
export async function stopAndWait(): Promise<void> {
  const ended = [...running].map(closing);
  stopAll();
  const hard = setTimeout(() => {
    for (const child of running) kill(child, 'SIGKILL');
  }, 10_000);
  await Promise.all(ended);
  clearTimeout(hard);
}

export async function fetched(url: string): Promise<string> {
  const answer = await fetch(url);
  if (!answer.ok) throw new Error(`${url} answered ${answer.status}`);
  return answer.text();
}

const listening = async (server: net.Server): Promise<number> => {
  server.listen(0, '127.0.0.1');
  await once(server, 'listening');
  return (server.address() as net.AddressInfo).port;
};

/** Ports nothing listens on, all held until all are chosen so that none is given twice. */
export async function freePorts(count: number): Promise<number[]> {
  const probes = Array.from({ length: count }, () => net.createServer());
  const ports = await Promise.all(probes.map(listening));
  await Promise.all(probes.map((p) => new Promise((done) => p.close(done))));
  return ports.some((p) => KEPT_FREE.has(p)) ? freePorts(count) : ports;
}

/** One file at an address of this machine's, as a release asset would be. */
export async function serveFile(file: string) {
  const body = await fs.readFile(file);
  const name = path.basename(file);
  const server = http.createServer((req, res) => {
    if (req.url !== `/${name}`) return void res.writeHead(404).end();
    res.writeHead(200, { 'content-type': 'application/gzip', 'content-length': body.length }).end(body);
  });
  const port = await listening(server);
  return {
    url: `http://127.0.0.1:${port}/${name}`,
    async close() {
      server.closeAllConnections();
      await new Promise((done) => server.close(done));
    },
  };
}
