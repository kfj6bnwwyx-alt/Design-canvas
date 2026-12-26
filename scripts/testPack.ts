/**
 * `npm run test:pack [-- --out <dir>]`: packs the canvas, installs the tarball the ways a person without a clone would,
 * and runs what was installed. Everything happens in a temporary folder with an npm prefix, cache and home of its own,
 * so nothing of this machine's is installed, linked or configured. Needs the network (the npm registry).
 *
 * `--out` keeps the tarball that passed, under its own name and as `design-canvas.tgz` (.github/workflows/release.yml).
 */
import fs from 'node:fs/promises';
import os from 'node:os';
import path from 'node:path';
import { parseArgs } from 'node:util';
import { packProblems } from './packList.ts';
import { type Env, fetched, freePorts, run, serveFile, startCanvas, stopAll } from './packRun.ts';

const REPO = path.resolve(import.meta.dirname, '..');
/** A release asset whose name doesn't change with the version, so `releases/latest/download/` has one address. */
const STABLE_NAME = 'design-canvas.tgz';

function check(ok: unknown, what: string): asserts ok {
  if (!ok) throw new Error(`Failed: ${what}`);
}

const said = (what: string) => process.stdout.write(`  ${what}\n`);

/** An environment that reaches none of this machine's npm settings, global packages or Claude settings. */
async function cleanEnv(work: string): Promise<Env> {
  const home = path.join(work, 'home');
  await fs.mkdir(home, { recursive: true });
  const kept = Object.entries(process.env).filter(([name]) => !/^(npm_|CANVAS_|NODE_PATH$)/i.test(name));
  return {
    ...Object.fromEntries(kept),
    PATH: `${path.dirname(process.execPath)}${path.delimiter}${process.env.PATH ?? ''}`,
    HOME: home,
    npm_config_cache: path.join(work, 'cache'),
    npm_config_userconfig: path.join(home, 'npmrc'),
    npm_config_globalconfig: path.join(home, 'npmrc-global'),
    npm_config_update_notifier: 'false',
    // `canvas setup` must find no Claude Code or gh to sign in to or connect.
    CANVAS_CLAUDE_BIN: path.join(work, 'no-claude'),
    CANVAS_GH_BIN: path.join(work, 'no-gh'),
    CANVAS_CLAUDE_HOME: home,
  };
}

async function pack(work: string): Promise<string> {
  const into = path.join(work, 'pack');
  await fs.mkdir(into);
  // This runs `prepare`, so the tarball is always of a fresh build. The repo's own npm settings build it.
  await run('npm', ['pack', '--pack-destination', into], { cwd: REPO, env: process.env });
  const [name] = await fs.readdir(into);
  check(name?.endsWith('.tgz'), 'npm pack wrote a tarball');
  const tarball = path.join(into, name);
  const listed = await run('tar', ['-tzf', tarball], { cwd: work, env: process.env });
  const files = listed
    .split('\n')
    .filter(Boolean)
    .map((f) => f.replace(/^package\//, ''));
  const problems = packProblems(files);
  check(!problems.length, `the tarball's files\n${problems.join('\n')}`);
  said(`${name}: ${files.length} files, ${Math.round((await fs.stat(tarball)).size / 1024)} KB`);
  return tarball;
}

interface Installed {
  canvas: string;
  env: Env;
  work: string;
}

const installedRoot = (prefix: string) => path.join(prefix, 'lib/node_modules/visual-canvas');

/** `npm install -g` into a prefix of its own, from a local file or an address. */
async function install(work: string, env: Env, from: string, label: string): Promise<Installed> {
  const prefix = path.join(work, label);
  await run('npm', ['install', '-g', '--prefix', prefix, from], { cwd: work, env });
  const root = installedRoot(prefix);
  check((await fs.lstat(root)).isDirectory(), 'the package is copied in, not linked to a folder');
  const deps = await fs.readdir(path.join(root, 'node_modules')).catch((): string[] => []);
  const others = deps.filter((d) => !d.startsWith('.') && d !== 'playwright-core');
  check(!others.length, `nothing but playwright-core is installed with it, not ${others.join(', ')}`);
  check(deps.includes('playwright-core'), 'playwright-core is installed with it');
  return { canvas: path.join(prefix, 'bin/canvas'), env, work };
}

async function commands({ canvas, env, work }: Installed): Promise<string> {
  const { version } = JSON.parse(await fs.readFile(path.join(REPO, 'package.json'), 'utf8')) as { version: string };
  const at = { cwd: work, env };
  check((await run(canvas, ['--version'], at)).trim() === version, `canvas --version says ${version}`);
  check((await run(canvas, ['--help'], at)).includes('Usage: canvas setup'), 'canvas --help');
  const [port] = await freePorts(1);
  await run(canvas, ['setup', '--check', '--port', String(port)], at);
  const setup = await run(canvas, ['setup', '--port', String(port)], at);
  check(setup.includes('✓ Node') && setup.includes('Ready.'), 'canvas setup');
  return setup;
}

/** Start the installed canvas, fetch its page and what the page loads, and stop it. */
async function serves(command: string, args: string[], env: Env, work: string): Promise<void> {
  const [port, appPort, draftPort] = await freePorts(3);
  const project = await fs.mkdtemp(path.join(work, 'project-'));
  const ports = ['--port', port, '--app-port', appPort, '--draft-port', draftPort].map(String);
  const running = await startCanvas(command, [...args, '--no-app', '--no-claude', ...ports], { cwd: project, env });
  try {
    const board = `http://localhost:${port}/__canvas/`;
    const html = await fetched(board);
    const script = /src="(\/__canvas\/assets\/[^"]+\.js)"/.exec(html)?.[1];
    check(script, 'the board page names its script');
    check((await fetched(new URL(script, board).href)).length > 100_000, 'the board script is served');
    check((await fetched(`${board}api/config`)).includes('"noApp":true'), 'the canvas answers');
  } finally {
    await running.stop();
  }
}

/** `canvas publish` reads the viewer and two inspectors out of the package. */
async function publishes({ canvas, env, work }: Installed): Promise<void> {
  const project = path.join(work, 'published-project');
  await fs.mkdir(path.join(project, '.canvas'), { recursive: true });
  const screen = { id: 'f_1', path: '/', device: 'Desktop', x: 0, y: 0 };
  await fs.writeFile(
    path.join(project, '.canvas/board.json'),
    JSON.stringify({ version: 1, frames: [screen], notes: [], connectors: [] }),
  );
  const out = path.join(work, 'published');
  await run(canvas, ['publish', '--project', project, '--out', out, '--yes'], { cwd: project, env });
  for (const file of ['index.html', 'board.json', 'inspector.js'])
    check((await fs.stat(path.join(out, file))).size > 0, `the published board's ${file}`);
}

/**
 * As on a machine where npm couldn't add the optional package. It's taken off the install, since npm 11 installs it for
 * a global tarball even with `--omit=optional`.
 */
async function withoutPlaywright(work: string, env: Env, tarball: string): Promise<void> {
  const installed = await install(work, env, tarball, 'no-playwright');
  const root = installedRoot(path.join(work, 'no-playwright'));
  await fs.rm(path.join(root, 'node_modules/playwright-core'), { recursive: true });
  const setup = await commands(installed);
  check(setup.includes('the playwright-core package is missing'), 'setup says what is lost without playwright-core');
  check(setup.includes('Install the canvas again'), 'and how to get it');
  await serves(installed.canvas, [], env, work);
}

async function throughNpx(work: string, env: Env, from: string): Promise<void> {
  const cwd = await fs.mkdtemp(path.join(work, 'npx-'));
  const help = await run('npx', ['--yes', from, '--help'], { cwd, env });
  check(help.includes('Usage: canvas setup'), `npx ${from} --help`);
  await serves('npx', ['--yes', from], env, work);
}

async function keep(tarball: string, out: string): Promise<void> {
  await fs.mkdir(out, { recursive: true });
  for (const name of [path.basename(tarball), STABLE_NAME]) await fs.copyFile(tarball, path.join(out, name));
}

async function test(work: string, out: string | undefined): Promise<void> {
  const env = await cleanEnv(work);
  const tarball = await pack(work);
  const server = await serveFile(tarball);
  try {
    // By address, as from a GitHub release.
    const installed = await install(work, env, server.url, 'global');
    said('installed with npm install -g <address>');
    await commands(installed);
    await serves(installed.canvas, [], env, work);
    await publishes(installed);
    said('--version, --help, setup, the board and publish work');
    await withoutPlaywright(work, env, tarball);
    said('installed from the file, without playwright-core: it runs, and setup says what is lost');
    // With `file:`: npx takes a bare absolute path for a command to run.
    await throughNpx(work, env, `file:${tarball}`);
    await throughNpx(work, env, server.url);
    said('npx works from the file and from an address');
  } finally {
    await server.close();
  }
  if (out) await keep(tarball, out);
}

const { values } = parseArgs({ options: { out: { type: 'string' } } });
const work = await fs.mkdtemp(path.join(os.tmpdir(), 'canvas-pack-'));
const started = Date.now();
const cleanUp = async () => {
  stopAll();
  await fs.rm(work, { recursive: true, force: true });
};
for (const signal of ['SIGINT', 'SIGTERM'] as const) process.once(signal, () => cleanUp().then(() => process.exit(1)));
try {
  await test(work, values.out && path.resolve(values.out));
  said(`passed in ${Math.round((Date.now() - started) / 1000)} s`);
} finally {
  await cleanUp();
}
