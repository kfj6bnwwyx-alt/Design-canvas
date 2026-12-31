import fs from 'node:fs/promises';
import os from 'node:os';
import path from 'node:path';
import { afterEach, beforeEach, describe, expect, it } from 'vitest';
import { grantFor } from './runGrants.ts';
import { installs, keptFolders, keptFromCommands, namesWhatRuns, runsOutside } from './runsOutside.ts';

let root: string;
beforeEach(async () => {
  root = await fs.realpath(await fs.mkdtemp(path.join(os.tmpdir(), 'canvas-outside-')));
  for (const dir of ['src', 'packages/a/node_modules', 'node_modules/vite', 'dist', '.git', '.claude'])
    await fs.mkdir(path.join(root, dir), { recursive: true });
  for (const file of ['package.json', 'packages/a/package.json', 'packages/a/odd.config.ts', 'dist/package.json'])
    await fs.writeFile(path.join(root, file), '{"devDependencies":{"vite":"8"}}');
});
afterEach(() => fs.rm(root, { recursive: true, force: true }));

const RUN = ['package.json', 'yarn.lock', 'Dockerfile', 'deploy.sh', 'vite.config.mts', 'tsconfig.app.json', '.npmrc'];
const TOLD = [
  '.envrc',
  '.eslintrc.cjs',
  '.mcp.json',
  'CLAUDE.md',
  'AGENTS.md',
  'gulpfile.js',
  'turbo.json',
  'deno.json',
];

describe('runsOutside', () => {
  it('knows the files that run, or that an agent obeys, outside the sandbox', () => {
    expect([...RUN, ...TOLD].filter((name) => !runsOutside(name))).toEqual([]);
    expect(['Card.tsx', 'README.md', 'config.ts', 'data.json', 'package.ts', '.gitignore'].filter(runsOutside)).toEqual(
      [],
    );
  });

  it('is the rule a yes for the run goes by too', () => {
    for (const name of [...RUN, ...TOLD]) expect(grantFor('Edit', { file_path: `src/${name}` }, root), name).toBeNull();
  });
});

describe('namesWhatRuns', () => {
  it.each([
    ['echo x > package.json', 'package.json'],
    [`node -e "require('fs').writeFileSync('./vite.config.ts', '')"`, './vite.config.ts'],
    ['cp a .git/hooks/pre-commit', '.git/hooks/pre-commit'],
    ['tee packages/a/PACKAGE.json', 'packages/a/PACKAGE.json'],
    ['ln -s /x node_modules/.bin/vite', 'node_modules/.bin/vite'],
    ['sed -i "" s/a/b/ .claude/settings.json', '.claude/settings.json'],
    ['cat>.canvas/board.json', '.canvas/board.json'],
  ])('finds it in %s', (command, named) => {
    expect(namesWhatRuns(command)).toBe(named);
  });

  it.each([
    'npm test',
    'npx vitest run src',
    'ls -la',
    'git commit -m "add a card"',
    'echo x > src/a.ts',
    'cat .canvas/drafts/a.html',
  ])('finds nothing in %s', (command) => {
    expect(namesWhatRuns(command)).toBeNull();
    expect(installs(command)).toBeNull();
  });

  it('says how one changes packages, which no name in it tells', () => {
    expect(installs('cd src && npm install left-pad')).toBe('npm install');
    expect(installs('pnpm add x')).toBe('pnpm add');
  });
});

describe('keptFromCommands', () => {
  const kept = (platform: NodeJS.Platform) =>
    keptFromCommands(root, platform).map((p) => path.relative(root, p.replace(/\/$/, '')));

  it('is every such file and folder there is, and on a Mac those that could be made', () => {
    const mac = kept('darwin');
    for (const p of ['package.json', 'packages/a/package.json', 'packages/a/odd.config.ts', '.claude', '.git/hooks'])
      expect(mac).toContain(p);
    for (const p of [
      '.canvas/*.*',
      '.canvas/docs',
      '.canvas/drafts/*.ts',
      '.mcp.json',
      'vite.config.js',
      '*.config.ts',
      '.husky',
      'node_modules/.bin',
    ])
      expect(mac).toContain(p);
    expect(mac).toContain('packages/a/node_modules/.bin');
  });

  // Claude Code leaves out patterns there, and puts an empty file where one it's given is missing.
  it('names only what is there on Linux, with no patterns', () => {
    const linux = kept('linux');
    expect(linux).toContain('packages/a/odd.config.ts');
    expect(linux).toContain('.claude');
    expect(linux.filter((p) => /[*?[\]]/.test(p))).toEqual([]);
    expect(linux).not.toContain('vite.config.js');
  });

  it('leaves what a build or a test writes', () => {
    const mac = kept('darwin');
    for (const p of [
      'dist/package.json',
      'node_modules',
      'node_modules/.vite',
      'src',
      '.git',
      '.canvas',
      '.canvas/drafts',
    ])
      expect(mac).not.toContain(p);
  });

  it('is each thing in the canvas’s folder but the drafts', async () => {
    await fs.mkdir(path.join(root, '.canvas/drafts'), { recursive: true });
    await fs.writeFile(path.join(root, '.canvas/board.json'), '{}');
    expect(kept('linux').filter((p) => p.startsWith('.canvas'))).toEqual(['.canvas/board.json']);
  });

  it('is all of `.git` where that is a file, as in a worktree', async () => {
    await fs.rm(path.join(root, '.git'), { recursive: true });
    await fs.writeFile(path.join(root, '.git'), 'gitdir: /elsewhere');
    expect(kept('linux')).toContain('.git');
  });
});

describe('keptFolders', () => {
  it('names folders as they are from the project, and packages wherever they are', () => {
    expect(keptFolders(root, 'darwin')).toMatchObject({
      closed: expect.arrayContaining(['.canvas', '.claude', '.husky']),
      packages: ['node_modules', 'packages/a/node_modules'],
    });
    expect(keptFolders(root, 'linux').closed).toEqual(['.claude']);
  });
});
