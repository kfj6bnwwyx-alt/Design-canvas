/**
 * The app `canvas` opens when it's given no address: one already running from this folder, else one its own `dev` or
 * `start` script can start. Nothing of the project's is run to find it: its package.json is read as text.
 *
 * A server in a folder inside this one isn't this folder's (a git worktree there shows another checkout than the one
 * Claude edits), unless this folder's own script started it, as a workspace's does. Such a one is only told of.
 */
import fs from 'node:fs/promises';
import os from 'node:os';
import path from 'node:path';
import { readJson } from './detect/files.ts';
import { answers, servesPage } from './devFollow.ts';
import { findDevCommand, SCRIPTS } from './devServer.ts';
import { type Listening, listening, startersOf } from './listening.ts';
import { isProtectedRoot } from './protectedRoot.ts';

/** An app running from a folder inside this one, named from this one. */
export interface Nested {
  folder: string;
  url: URL;
}

export type FoundApp =
  /** `late`: it is this folder's server, but it hasn't answered with a page yet. */
  | { kind: 'running'; url: URL; late?: true }
  | { kind: 'several'; urls: URL[] }
  /** `unsure`: the script's usual port, passed over though the system couldn't say whose server has it. */
  | { kind: 'startable'; url: URL; script: string; unsure?: number; nested?: Nested[] }
  | { kind: 'none'; nested?: Nested[] };

/** What is asked of the machine, so a test can answer for it. */
export interface FindProbes {
  listening: () => Promise<Listening[] | null>;
  servesPage: (url: URL) => Promise<boolean | 'late'>;
  /** Whether this address is a canvas's own server. */
  isCanvas: (url: URL) => Promise<boolean>;
  /** Whether anything answers on this port of this machine. */
  answers: (port: number) => Promise<boolean>;
  /** The folders of the processes above this one whose command `matches`. */
  startersOf: (pid: number, matches: (command: string) => boolean) => Promise<string[]>;
  home: string;
}

/** A dev server's first page may be compiled as it's asked for. */
const PAGE_WAIT = 5000;

async function isCanvas(url: URL): Promise<boolean> {
  try {
    const res = await fetch(new URL('/__canvas/api/config', url), { signal: AbortSignal.timeout(1500) });
    const config = (await res.json()) as { project?: unknown; appPort?: unknown };
    return typeof config.project === 'string' && typeof config.appPort === 'number';
  } catch {
    return false;
  }
}

/** Whether `url` serves a page, told apart from one that hasn't answered within `wait`, as a first compile may not. */
export async function pageAt(url: URL, wait = PAGE_WAIT): Promise<boolean | 'late'> {
  const asked = performance.now();
  if (await servesPage(url, wait)) return true;
  // A timer may fire a little short of its time.
  return performance.now() - asked >= wait * 0.9 ? 'late' : false;
}

const realProbes: FindProbes = {
  listening: () => listening(),
  servesPage: (url) => pageAt(url),
  isCanvas,
  answers: (port) => answers(new URL(`http://localhost:${port}/`)),
  startersOf: (pid, matches) => startersOf(pid, matches),
  home: os.homedir(),
};

const real = (folder: string) => fs.realpath(folder).catch(() => path.resolve(folder));

const isInside = (inner: string, folder: string) => inner.startsWith(folder + path.sep);

const RUNNERS = new Set(['npm', 'pnpm', 'yarn', 'bun']);

/** `npm run dev`, `pnpm -r dev` or `node …/yarn.js start`: a package manager running a script an app is started by. */
function runsAppScript(command: string): boolean {
  const words = command.split(/\s+/);
  const at = words.slice(0, 2).findIndex((word) => RUNNERS.has(path.basename(word).replace(/\.[cm]?js$/, '')));
  return at >= 0 && words.slice(at + 1).some((word) => SCRIPTS.includes(word));
}

/** Whether a folder between `inner` and `folder`, `inner` included, is a checkout of its own. */
async function inOwnCheckout(inner: string, folder: string): Promise<boolean> {
  for (let at = inner; isInside(at, folder); at = path.dirname(at)) {
    const held = await fs.lstat(path.join(at, '.git')).catch(() => null);
    if (held) return true;
  }
  return false;
}

/** Whether a server whose process is in `started` is `root`'s own: from it, or started inside it by its script. */
async function isOwn(server: Listening, started: string, root: string, probes: FindProbes): Promise<boolean> {
  if (started === root) return true;
  if (!isInside(started, root) || (await inOwnCheckout(started, root))) return false;
  const starters = await probes.startersOf(server.pid, runsAppScript);
  return (await Promise.all(starters.map(real))).includes(root);
}

const urlAt = (host: string, port: number) => new URL(`http://${host.includes(':') ? `[${host}]` : host}:${port}/`);

/**
 * The address to know this folder's server by: `localhost`, unless another folder's server has the port too, on another
 * address, when only the server's own address is sure to reach ours.
 */
function addressFor(mine: Listening, others: Listening[]): URL {
  if (!others.some((o) => o.port === mine.port)) return urlAt('localhost', mine.port);
  return urlAt(mine.hostname === '*' ? '127.0.0.1' : mine.hostname, mine.port);
}

/** One address for each port, in port order. */
function byPort(found: { server: Listening; url: URL }[]): URL[] {
  const ports = new Map(found.map((s) => [s.server.port, s.url]));
  return [...ports].sort(([a], [b]) => a - b).map(([, url]) => url);
}

interface Found {
  server: Listening;
  url: URL;
  page: boolean | 'late';
}

/** Each of these servers asked for its page, the canvas's own left out. */
async function askPages(asked: Listening[], urlOf: (server: Listening) => URL, probes: FindProbes): Promise<Found[]> {
  const served = await Promise.all(
    asked.map(async (server) => {
      const url = urlOf(server);
      return { server, url, canvas: await probes.isCanvas(url), page: await probes.servesPage(url) };
    }),
  );
  // A canvas's one process serves the board, the app framed in it and the drafts.
  const canvases = new Set(served.filter((s) => s.canvas).map((s) => s.server.pid));
  return served.filter((s) => !canvases.has(s.server.pid));
}

/** Those that serve a page, else those not answered yet. */
function answering(found: Found[]): Found[] {
  const pages = found.filter((s) => s.page === true);
  return pages.length ? pages : found.filter((s) => s.page === 'late');
}

/** The apps running from folders inside `root` that aren't its own, each by its folder and port, once. */
async function nestedApps(root: string, all: Listening[], folderOf: Map<Listening, string>, probes: FindProbes) {
  const inside = all.filter((s) => isInside(folderOf.get(s) as string, root));
  const urlOf = (server: Listening) =>
    addressFor(
      server,
      all.filter((o) => folderOf.get(o) !== folderOf.get(server)),
    );
  const found = answering(await askPages(inside, urlOf, probes));
  const apps = new Map(
    found.map((s): [number, Nested] => [
      s.server.port,
      { folder: path.relative(root, folderOf.get(s.server) as string), url: s.url },
    ]),
  );
  return [...apps].sort(([a], [b]) => a - b).map(([, app]) => app);
}

/** This folder's apps, and where it has none, those running inside it. */
async function runningApps(folder: string, all: Listening[], probes: FindProbes) {
  const root = await real(folder);
  const folders = await Promise.all(all.map(async (s): Promise<[Listening, string]> => [s, await real(s.folder)]));
  const own = await Promise.all(folders.map(([s, started]) => isOwn(s, started, root, probes)));
  const mine = all.filter((_, i) => own[i]);
  const others = all.filter((_, i) => !own[i]);
  const found = answering(await askPages(mine, (server) => addressFor(server, others), probes));
  const nested = found.length ? [] : await nestedApps(root, others, new Map(folders), probes);
  return { urls: byPort(found), late: found[0]?.page === 'late', nested };
}

/** Each framework's own port, known by a word of the script, else by a dependency. */
const FRAMEWORKS: { port: number; command: RegExp; dependency: string }[] = [
  { port: 6006, command: /\bstorybook\b/, dependency: 'storybook' },
  { port: 3000, command: /\bnext\b/, dependency: 'next' },
  { port: 3000, command: /\bnuxi?t?\b/, dependency: 'nuxt' },
  { port: 4321, command: /\bastro\b/, dependency: 'astro' },
  { port: 4200, command: /\bng\b/, dependency: '@angular/core' },
  { port: 3000, command: /\bremix dev\b/, dependency: '@remix-run/dev' },
  { port: 5173, command: /\b(?:vite|svelte-kit)\b/, dependency: '@sveltejs/kit' },
  { port: 5173, command: /\bvite\b/, dependency: 'vite' },
];
const NAMED_PORT = /(?:^|\s)(?:--port|-p)(?:\s+|=)(\d{2,5})\b/;
const OTHERWISE = 3000;

async function usualPort(folder: string, script: string): Promise<number> {
  const named = NAMED_PORT.exec(script);
  if (named) return Number(named[1]);
  const byCommand = FRAMEWORKS.find((f) => f.command.test(script));
  if (byCommand) return byCommand.port;
  const pkg = (await readJson(path.join(folder, 'package.json'))) as Record<string, object> | null;
  const deps = { ...pkg?.dependencies, ...pkg?.devDependencies };
  return FRAMEWORKS.find((f) => f.dependency in deps)?.port ?? OTHERWISE;
}

/** How far past a framework's port a free one is looked for. */
const PORTS_TRIED = 50;

/** The first port from `port` that nothing answers on, so that another project's app is never shown as this one's. */
async function freeFrom(port: number, probes: FindProbes): Promise<number | null> {
  for (let next = port; next < port + PORTS_TRIED; next++) if (!(await probes.answers(next))) return next;
  return null;
}

type Unstarted = Extract<FoundApp, { kind: 'startable' | 'none' }>;

/** The app the folder's script can start, at a port nothing holds: the script's word alone makes no port this folder's. */
async function startable(folder: string, listed: boolean, probes: FindProbes): Promise<Unstarted> {
  const command = await findDevCommand(folder);
  if (!command) return { kind: 'none' };
  const usual = await usualPort(folder, command.text);
  const port = await freeFrom(usual, probes);
  if (port === null) return { kind: 'none' };
  const unsure = !listed && port !== usual ? { unsure: usual } : {};
  return { kind: 'startable', url: urlAt('localhost', port), script: command.script, ...unsure };
}

export async function findApp(folder: string, probes: FindProbes = realProbes): Promise<FoundApp> {
  // A home or root folder is nobody's app: whatever runs from it was only started there.
  if (isProtectedRoot(await real(folder), await real(probes.home))) return { kind: 'none' };
  const all = await probes.listening();
  const { urls, late, nested } = all ? await runningApps(folder, all, probes) : { urls: [], late: false, nested: [] };
  if (urls.length > 1) return { kind: 'several', urls };
  if (urls.length === 1) return { kind: 'running', url: urls[0], ...(late && { late: true as const }) };
  const app = await startable(folder, !!all, probes);
  return nested.length ? { ...app, nested } : app;
}
