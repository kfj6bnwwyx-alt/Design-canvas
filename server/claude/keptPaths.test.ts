import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { keptFromCommands } from './command.ts';
import { keptByPath, lookAhead, lookThrough } from './keptPaths.ts';

let root: string;
const write = (at: string, text = '{}') => {
  fs.mkdirSync(path.dirname(path.join(root, at)), { recursive: true });
  fs.writeFileSync(path.join(root, at), text);
};
beforeEach(() => {
  root = fs.realpathSync(fs.mkdtempSync(path.join(os.tmpdir(), 'canvas-paths-')));
  write('package.json', '{"devDependencies":{"vite":"8"}}');
  write('packages/a/package.json');
  write('packages/a/odd.config.ts');
  write('packages/a/node_modules/x/index.js');
  write('dist/package.json');
  write('vendor/x/.git', 'gitdir: ../../.git/modules/x');
  write('.git/config', '');
  write('.claude/settings.json');
});
afterEach(() => {
  vi.restoreAllMocks();
  fs.rmSync(root, { recursive: true, force: true });
});

const linux = () => keptFromCommands(root, 'linux').map((p) => path.relative(root, p));
const codex = (platform: NodeJS.Platform = 'darwin') => keptByPath(root, () => false, platform);

// Claude Code leaves out patterns there, and puts an empty file where one it's given is missing.
describe('keptFromCommands on Linux', () => {
  it('names only what is there, with no patterns', () => {
    write('.env');
    expect(linux()).toEqual(expect.arrayContaining(['packages/a/odd.config.ts', '.claude', 'vendor/x/.git', '.env']));
    expect(linux().filter((p) => /[*?[\]]/.test(p))).toEqual([]);
    for (const p of ['vite.config.js', 'dist/package.json']) expect(linux()).not.toContain(p);
  });

  it('is each thing in the canvas’s folder but the drafts', () => {
    write('.canvas/drafts/a.html');
    write('.canvas/board.json');
    expect(linux().filter((p) => p.startsWith('.canvas'))).toEqual(['.canvas/board.json']);
  });

  it('is all of `.git` where that is a file, as in a worktree', () => {
    fs.rmSync(path.join(root, '.git'), { recursive: true });
    write('.git', 'gitdir: /elsewhere');
    expect(linux()).toContain('.git');
  });

  it('stays short enough to be one argument', () => {
    for (let i = 0; i < 900; i++) write(`packages/a-package-with-a-long-name-${i}/package.json`);
    expect(JSON.stringify(keptFromCommands(root, 'linux')).length).toBeLessThan(64_000);
  });
});

describe('keptByPath', () => {
  it('is what is there and the usual names, the package folders and each submodule', () => {
    const { closed, packages, open } = codex();
    expect(closed).toEqual(
      expect.arrayContaining(['.canvas', '.claude', 'vite.config.js', '.mcp.json', 'vendor/x/.git']),
    );
    expect(closed).toEqual(expect.arrayContaining(['packages/a/package.json', 'packages/a/node_modules/.cache/jiti']));
    expect(packages).toEqual(['packages/a/node_modules']);
    expect(open).toBe(0);
    expect(codex('linux').closed).not.toContain('.mcp.json');
  });

  it('closes what a git hook reads its commands from, there or not', () => {
    expect(codex().closed).not.toContain('lefthook.yaml');
    write('.git/hooks/post-commit', 'x');
    write('.git/hooks/pre-commit', 'exec lefthook run pre-commit');
    expect(codex().closed).toEqual(expect.arrayContaining(['lefthook.yml', 'lefthook.yaml', '.lefthook.yaml']));
  });

  it('gives no place that matters to files a command could make by the dozen', () => {
    lookThrough(root);
    for (let i = 0; i < 60; i++) {
      write(`a/t/${i}.sh`);
      write(`a/p${i}/package.json`);
      write(`a/p${i}/node_modules/x`);
    }
    const { closed, packages, open } = codex();
    const matter = ['package.json', 'vite.config.js', 'vite.config.ts', '.mcp.json', '.claude', '.vscode', '.husky'];
    expect(matter.filter((at) => !closed.includes(at))).toEqual([]);
    // What was there before they came is still first.
    expect(closed).toEqual(expect.arrayContaining(['packages/a/package.json', 'packages/a/odd.config.ts']));
    expect(packages).toContain('packages/a/node_modules');
    expect(closed.length).toBeLessThanOrEqual(50);
    expect(open).toBeGreaterThan(100);
  });
});

describe('lookAhead', () => {
  it('leaves the next look with no folder to read but one that changed', async () => {
    for (let i = 0; i < 120; i++) write(`src/f${i}/package.json`);
    await lookAhead(root);
    const reads = vi.spyOn(fs, 'readdirSync');
    expect(lookThrough(root).files).toContain('src/f119/package.json');
    expect(reads).not.toHaveBeenCalled();
    write('src/f3/made.sh');
    expect(lookThrough(root).files).toContain('src/f3/made.sh');
    expect(reads).toHaveBeenCalledTimes(1);
  });

  it('lets everything else have its turn while it looks', async () => {
    for (let i = 0; i < 120; i++) write(`src/f${i}/a.ts`);
    let turns = 0;
    const count = () => {
      turns++;
      if (turns < 100) setImmediate(count);
    };
    setImmediate(count);
    await lookAhead(root);
    expect(turns).toBeGreaterThan(0);
  });
});
