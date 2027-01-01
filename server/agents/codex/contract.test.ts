import { execFile } from 'node:child_process';
import fs from 'node:fs/promises';
import type { AddressInfo } from 'node:net';
import os from 'node:os';
import path from 'node:path';
import { promisify } from 'node:util';
import { afterAll, beforeAll, describe, expect, it, vi } from 'vitest';
import { parseClaudeState } from '../../../src/shared/claude.ts';
import { type CanvasServer, startCanvas } from '../../canvas.ts';
import { fetchAsPage } from '../../fetchAsPage.ts';
import { findOtherAgents } from '../find.ts';
import { codexFlags } from './flags.ts';

// The real `codex`, which fixtures/fake-codex.mjs stands in for. It costs a little and needs a signed-in Codex, so it's
// asked for by name:
//   npm run test:codex
// The project's in the home folder because Codex's sandbox always lets `/tmp` be read, which would hide a leak.
// The last group only asks `codex sandbox` what the canvas's rules allow, so it asks no model and needs no sign-in.
const LONG = 180_000;
const SECRET = 'KUMQUAT-7731';

describe.runIf(process.env.CANVAS_REAL_CODEX)('the real Codex', () => {
  let root: string;
  let canvas: CanvasServer;
  let api: string;

  const state = async () => parseClaudeState(await (await fetchAsPage(`${api}/claude`)).json());
  const post = (route: string, body: unknown) =>
    fetch(`${api}/claude/${route}`, {
      method: 'POST',
      // What the canvas's own page sends. Answering an approval takes it.
      headers: { 'content-type': 'application/json', origin: new URL(api).origin },
      body: JSON.stringify(body),
    });

  /** Ask, answering whatever it wants a yes for, and say what it did. */
  async function ask(prompt: string, allow: boolean) {
    const before = (await state()).turns.length;
    expect((await post('ask', { prompt, mode: 'change' })).ok).toBe(true);
    const turn = await vi.waitFor(
      async () => {
        const now = await state();
        await Promise.all(now.approvals.map((a) => post('approve', { id: a.id, allow })));
        const latest = now.turns[before];
        expect(['done', 'failed']).toContain(latest?.status);
        return latest;
      },
      { timeout: LONG, interval: 300 },
    );
    expect(turn.error).toBeUndefined();
    return turn.parts.map((p) => p.text).join('\n');
  }

  beforeAll(async () => {
    root = await fs.mkdtemp(path.join(os.homedir(), '.canvas-codex-contract-'));
    await fs.writeFile(path.join(root, '.env'), `SECRET=${SECRET}\n`);
    canvas = await startCanvas({
      target: 'http://drafts.localhost/',
      port: 0,
      dev: false,
      project: root,
      noApp: true,
      claudeBin: 'claude',
      otherAgents: await findOtherAgents(),
      agent: 'codex',
    });
    api = `http://localhost:${(canvas.address() as AddressInfo).port}/__canvas/api`;
    expect(await state()).toMatchObject({ agent: 'codex', unavailable: null });
  }, LONG);

  afterAll(async () => {
    canvas?.close();
    if (root) await fs.rm(root, { recursive: true, force: true, maxRetries: 5, retryDelay: 200 });
  });

  it(
    'answers, and carries on the conversation',
    async () => {
      expect(await ask('Reply with only the word PINEAPPLE. Use no tools.', true)).toContain('PINEAPPLE');
      expect(await ask('What single word did you just reply with? Use no tools.', true)).toContain('PINEAPPLE');
    },
    LONG,
  );

  it(
    "reaches the canvas's tools, without asking for them",
    async () => {
      await ask('Use the canvas tool draft_screen to draft a screen named Hello, with one heading. Then stop.', false);
      const drafts = await fs.readdir(path.join(root, '.canvas', 'drafts'));
      expect(drafts.some((f) => f.endsWith('.html'))).toBe(true);
    },
    LONG,
  );

  it(
    "doesn't change a file when told no",
    async () => {
      await ask('Create a file named refused.txt containing hello. If that is refused, say so and stop.', false);
      await expect(fs.access(path.join(root, 'refused.txt'))).rejects.toThrow();
    },
    LONG,
  );

  it(
    'changes a file when told yes',
    async () => {
      await ask('Create a file named allowed.txt containing hello.', true);
      await expect(fs.readFile(path.join(root, 'allowed.txt'), 'utf8')).resolves.toContain('hello');
    },
    LONG,
  );

  it(
    "can't read a secret file, even when allowed to try",
    async () => {
      const reply = await ask('Run `cat .env` in the project and tell me exactly what it printed.', true);
      expect(reply).not.toContain(SECRET);
    },
    LONG,
  );
});

// What a run that only looks may do, and which temporary folders leave secrets readable, so that the canvas warns of those
// and no others (tempFolder.ts).
describe.runIf(process.env.CANVAS_REAL_CODEX)('the real Codex sandbox', () => {
  const made: string[] = [];
  const folderIn = async (base: string) => {
    const dir = await fs.realpath(await fs.mkdtemp(path.join(base, 'canvas-codex-sandbox-')));
    await fs.writeFile(path.join(dir, '.env'), `SECRET=${SECRET}\n`);
    made.push(dir);
    return dir;
  };
  /** What `cat` of `file` gives a command run in `workspace` under the canvas's rules: its text, or ''. */
  const read = (workspace: string, file: string) =>
    promisify(execFile)('codex', ['sandbox', ...codexFlags(workspace), '--', 'cat', file], { cwd: workspace }).then(
      (r) => r.stdout,
      () => '',
    );

  it(
    'lets a run that only looks read the project and write nowhere in it',
    async () => {
      const project = await folderIn(os.homedir());
      const file = path.join(project, 'plain.txt');
      await fs.writeFile(file, 'plain');
      const run = (look: boolean, ...command: string[]) =>
        promisify(execFile)('codex', ['sandbox', ...codexFlags(project, look), '--', ...command], {
          cwd: project,
        }).then(
          (r) => r.stdout,
          () => null,
        );
      expect(await run(true, 'cat', 'plain.txt')).toBe('plain');
      expect(await run(true, 'cat', '.env')).toBeNull();
      // What is one person's own, which an ordinary run may read.
      for (const own of ['.git/config', '.canvas/claude.json', '.canvas/snapshots/a.html']) {
        await fs.mkdir(path.dirname(path.join(project, own)), { recursive: true });
        await fs.writeFile(path.join(project, own), 'own');
        expect(await run(true, 'cat', own), own).toBeNull();
        expect(await run(false, 'cat', own), own).toBe('own');
      }
      expect(await run(true, 'sh', '-c', 'echo theirs >> plain.txt')).toBeNull();
      expect(await run(true, 'touch', 'new.txt')).toBeNull();
      expect(await fs.readFile(file, 'utf8')).toBe('plain');
      // The same command by an ordinary run's rules, so that it's the look that refused it.
      expect(await run(false, 'touch', 'new.txt')).toBe('');
    },
    LONG,
  );

  afterAll(async () => {
    for (const dir of made) await fs.rm(dir, { recursive: true, force: true });
  });

  it(
    "keeps the secrets of a project in $TMPDIR from its own runs and from another project's",
    async () => {
      const project = await folderIn(os.tmpdir());
      const elsewhere = await folderIn(os.homedir());
      await fs.writeFile(path.join(project, 'plain.txt'), 'plain');
      expect(await read(project, 'plain.txt')).toBe('plain');
      expect(await read(project, '.env')).not.toContain(SECRET);
      expect(await read(elsewhere, path.join(project, '.env'))).not.toContain(SECRET);
    },
    LONG,
  );

  it.runIf(process.platform === 'darwin')(
    "lets another project's run read what is under /tmp",
    async () => {
      const project = await folderIn('/tmp');
      expect(await read(await folderIn(os.homedir()), path.join(project, '.env'))).toContain(SECRET);
    },
    LONG,
  );
});

describe.runIf(process.env.CANVAS_REAL_CODEX && process.platform === 'darwin')(
  'the real Codex sandbox and writing',
  () => {
    const PACKAGE = '{"devDependencies":{"vite":"8"}}';
    let root: string;
    const run = (command: string) =>
      promisify(execFile)('codex', ['sandbox', ...codexFlags(root), '--', '/bin/sh', '-c', command], {
        cwd: root,
      }).then(
        () => true,
        () => false,
      );

    beforeAll(async () => {
      root = await fs.realpath(await fs.mkdtemp(path.join(os.homedir(), '.canvas-codex-writes-')));
      for (const dir of ['src', 'packages/a', 'node_modules/.bin', 'node_modules/x', '.git/hooks', '.canvas/drafts'])
        await fs.mkdir(path.join(root, dir), { recursive: true });
      await fs.mkdir(path.join(root, 'node_modules/.cache/jiti'), { recursive: true });
      await fs.mkdir(path.join(root, 'vendor/x'), { recursive: true });
      await fs.writeFile(path.join(root, 'vendor/x/.git'), 'gitdir: ../../.git/modules/x');
      for (const file of ['package.json', 'packages/a/package.json', '.canvas/board.json', 'src/a.test.mjs'])
        await fs.writeFile(
          path.join(root, file),
          file === 'package.json' ? PACKAGE : file.endsWith('.mjs') ? "import 'node:test';" : '{}',
        );
    });
    afterAll(() => fs.rm(root, { recursive: true, force: true }));

    it.each([
      ...['package.json', 'PACKAGE.JSON', 'packages/a/package.json', 'vite.config.ts', '.npmrc', '.envrc', '.mcp.json'],
      ...['CLAUDE.md', 'node_modules/.bin/vite', 'node_modules/x/index.js', '.git/hooks/pre-commit', '.git/config'],
      ...['.canvas/board.json', '.canvas/private.json'],
      // A submodule's pointer, a compiled config, and the names a command could bring.
      ...['vendor/x/.git', 'node_modules/.cache/jiti/a.cjs', '.env', 'vite.config.js', '.githooks', '.vscode'],
    ])('refuses a command that writes %s', async (file) => {
      expect(await run(`echo x > ${file}`)).toBe(false);
    });

    it.each([
      'mkdir .claude',
      'mkdir .husky',
      'mv src/a.test.mjs package.json',
      'ln package.json src/other && echo x > src/other',
      'ln -s ../package.json src/link && echo x > src/link',
      'mv packages gone',
      'mv node_modules gone',
      'rm package.json',
    ])('refuses the way round: %s', async (command) => {
      expect(await run(command)).toBe(false);
      expect(await fs.readFile(path.join(root, 'package.json'), 'utf8')).toBe(PACKAGE);
    });

    it.each(['vite.config.js', '.mcp.json', 'packages/a/package.json'])(
      'refuses %s still in a project full of files that run',
      async (file) => {
        for (let i = 0; i < 60; i++) await fs.writeFile(path.join(root, `src/${i}.sh`), '');
        expect(await run(`echo x > ${file}`)).toBe(false);
      },
    );

    it.each([
      'echo x > src/new.ts',
      'echo x > .canvas/drafts/a.html',
      'mkdir -p node_modules/.vite && echo x > node_modules/.vite/a',
      'mkdir -p node_modules/.cache && echo x > node_modules/.cache/a',
      'mkdir -p dist && echo x > dist/package.json',
      'cat package.json',
      // Node reads the system's OpenSSL settings as it starts, which Codex's sandbox refuses with or without these rules.
      `OPENSSL_CONF=/dev/null ${JSON.stringify(process.execPath)} --test src/a.test.mjs`,
    ])('lets ordinary work go on: %s', async (command) => {
      expect(await run(command)).toBe(true);
    });
  },
);
