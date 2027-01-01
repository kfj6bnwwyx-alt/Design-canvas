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
import { readRecords, shippedPackages } from './bundled.mjs';
import { viewerShare } from './notices.mjs';
import { localPaths, noticesMissing, packProblems } from './packList.ts';
import { type Env, fetched, freePorts, run, serveFile, startCanvas, startUntil, stopAll } from './packRun.ts';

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

/** The notices name every bundled package, by the records of the build `npm pack` just made, and no file names a folder
 * of this machine. */
async function holdsWhatItShould(work: string, tarball: string): Promise<void> {
  const into = path.join(work, 'unpacked');
  await fs.mkdir(into);
  await run('tar', ['-xzf', tarball, '-C', into], { cwd: work, env: process.env });
  const root = path.join(into, 'package');
  const records = await readRecords();
  for (const [file, metafile] of [
    ['dist/THIRD-PARTY-NOTICES.txt', records],
    ['dist/viewer/THIRD-PARTY-NOTICES.txt', viewerShare(records)],
  ] as const) {
    const missing = noticesMissing(await fs.readFile(path.join(root, file), 'utf8'), shippedPackages(metafile));
    check(!missing.length, `${file} has a section for every bundled package, not: ${missing.join(', ')}`);
  }
  const entries = await fs.readdir(root, { recursive: true, withFileTypes: true });
  const texts = await Promise.all(
    entries
      .filter((e) => e.isFile())
      .map(async (e) => {
        const file = path.join(e.parentPath, e.name);
        return { name: path.relative(root, file), text: await fs.readFile(file, 'utf8') };
      }),
  );
  const local = localPaths(texts, [REPO, await fs.realpath(REPO), os.homedir(), work]);
  check(!local.length, `no file holds a path of this machine\n${local.join('\n')}`);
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
  await holdsWhatItShould(work, tarball);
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
    check((await fetched(`${board}api/config`)).includes(`"appPort":${appPort}`), 'the canvas answers');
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
  for (const file of ['index.html', 'board.json', 'inspector.js', 'THIRD-PARTY-NOTICES.txt'])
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

/** Every file of a folder with what it holds, to see that nothing in it changed. */
async function contents(dir: string): Promise<string> {
  const entries = await fs.readdir(dir, { recursive: true, withFileTypes: true });
  const files = entries.filter((e) => e.isFile()).map((e) => path.join(e.parentPath, e.name));
  const read = await Promise.all(files.sort().map(async (f) => `${f}: ${await fs.readFile(f, 'utf8')}`));
  return read.join('\n');
}

/**
 * Over an install that is a link to a clone (`npm link`): the package takes the link's place, and the clone stays as it
 * was. A stand-in for the clone, so that nothing could reach this one.
 */
async function overAClone(work: string, env: Env, tarball: string): Promise<void> {
  const clone = path.join(work, 'clone');
  await fs.mkdir(path.join(clone, 'bin'), { recursive: true });
  const pkg = { name: 'visual-canvas', version: '0.0.0-clone', bin: { canvas: 'bin/canvas.js' } };
  await fs.writeFile(path.join(clone, 'package.json'), JSON.stringify(pkg));
  await fs.writeFile(path.join(clone, 'bin/canvas.js'), '#!/usr/bin/env node\nconsole.log("0.0.0-clone");\n', {
    mode: 0o755,
  });
  const prefix = path.join(work, 'over-clone');
  await run('npm', ['install', '-g', '--prefix', prefix, clone], { cwd: work, env });
  check((await fs.lstat(installedRoot(prefix))).isSymbolicLink(), 'the stand-in clone is linked');
  const before = await contents(clone);
  await commands(await install(work, env, tarball, 'over-clone'));
  check((await contents(clone)) === before, "the clone's files are unchanged");
}

/** `canvas` alone, in the folder of an app that is running. */
async function findsTheApp({ canvas, env, work }: Installed): Promise<void> {
  const project = await fs.mkdtemp(path.join(work, 'app-'));
  const [appPort, port, framed, drafts] = await freePorts(4);
  await fs.writeFile(
    path.join(project, 'app.mjs'),
    `import http from 'node:http';
http.createServer((_q, res) => res.writeHead(200, { 'content-type': 'text/html' }).end('<p>app</p>'))
  .listen(${appPort}, () => console.log('up'));
`,
  );
  await fs.writeFile(path.join(project, 'package.json'), JSON.stringify({ scripts: { dev: 'node app.mjs' } }));
  const where = { cwd: project, env };
  const app = await startUntil(process.execPath, ['app.mjs'], where, /up/);
  const ports = ['--port', port, '--app-port', framed, '--draft-port', drafts].map(String);
  // The app's line is the last it prints as it starts.
  const running = await startUntil(canvas, ['--no-open', '--no-claude', ...ports], where, /^ {2}App +http.*$/m);
  try {
    check(running.said().includes(`Found your app at http://localhost:${appPort}`), 'canvas finds the running app');
  } finally {
    await running.stop();
    await app.stop();
  }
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
    await findsTheApp(installed);
    said("canvas alone finds the running app of the folder it's in");
    await overAClone(work, env, tarball);
    said('installed over a link from a clone, which is left as it was');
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
