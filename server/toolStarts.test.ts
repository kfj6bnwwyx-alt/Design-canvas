import fs from 'node:fs';
import path from 'node:path';
import { describe, expect, it } from 'vitest';

const WITH_TYPE = "import { type ChildProcess, spawn } from 'node:child_process';";
const SCRIPT = "the project's own script, with the PATH it needs";

/**
 * What may start a process itself: how it takes in Node's module, once and under no other name, and every call that
 * starts one, by the program as it is written there. Anything else goes through `startTool` (tools.ts), or a
 * repository's `node_modules/.bin/git` could be what runs.
 */
const MAY: Record<string, { takes: string; starts: string[]; why: string }> = {
  'server/tools.ts': {
    takes: "import { type ChildProcess, type SpawnOptions, spawn } from 'node:child_process';",
    starts: ['spawn(findTool(bin) ?? nowhere(bin),'],
    why: 'the one way in for a tool',
  },
  'server/devServer.ts': { takes: WITH_TYPE, starts: ['spawn(command.runner,'], why: SCRIPT },
  'server/alsoScripts.ts': { takes: WITH_TYPE, starts: ['spawn(runner,'], why: SCRIPT },
  'server/listening.ts': {
    takes: "import { execFile } from 'node:child_process';",
    starts: ['execFile(LSOF,', 'execFile(PS,'],
    why: 'each named by its whole path',
  },
};

/** What starts a tool in a folder of its choosing, the project's: an agent at work on it. The rest start in the home folder. */
const IN_THE_PROJECT = ['server/agents/rpcRun.ts', 'server/claude/process.ts'];

const isCode = (file: string) => /\.[cm]?[jt]sx?$/.test(file) && !/\.(?:test|testing)\.[cm]?tsx?$/.test(file);
const files = ['server', 'adapters', 'bin', 'src'].flatMap((folder) =>
  fs
    .readdirSync(folder, { recursive: true, encoding: 'utf8' })
    .map((name) => path.posix.join(folder, name.split(path.sep).join('/')))
    .filter(isCode),
);
const read = (file: string) => fs.readFileSync(file, 'utf8');

/** Node's module that starts them, however it is asked for; its types alone start nothing. */
const ASKS = /(?:\bfrom|\bimport|\brequire|\bgetBuiltinModule)\s*\(?\s*['"`](?:node:)?(?:child_process|cluster)['"`]/;
const withoutTypes = (code: string) => code.replace(/^import type .*$/gm, '');
const asks = (code: string) => ASKS.test(withoutTypes(code));
const mentions = (code: string) => withoutTypes(code).match(/child_process|cluster/g)?.length ?? 0;

/** Each call that starts one, up to the end of its first argument. `.exec(` is left out: a pattern has one too. */
const started = (code: string) =>
  [...code.matchAll(/(?:(?<![.\w])exec|\b(?:spawn|spawnSync|execSync|execFile|execFileSync|fork))\([^,;\n]*,?/g)].map(
    (m) => m[0],
  );

describe('what starts a process', () => {
  it('is the resolver, and the few that have to be otherwise', () => {
    expect(files.filter((file) => asks(read(file))).sort()).toEqual(Object.keys(MAY).sort());
  });

  it.each(Object.entries(MAY))('%s starts only what it may', (file, { takes, starts }) => {
    expect(read(file).split('\n')).toContain(takes);
    expect(mentions(read(file))).toBe(1);
    expect(started(read(file))).toEqual(starts);
  });

  it('starts a tool in the project only where an agent works on it', () => {
    const starters = files.filter((file) => file !== 'server/tools.ts' && /\bstartTool\b/.test(read(file)));
    expect(starters.length).toBeGreaterThan(IN_THE_PROJECT.length);
    expect(starters.filter((file) => /\bcwd:/.test(read(file))).sort()).toEqual(IN_THE_PROJECT);
  });

  it('names a tool by its name, never by a path', () => {
    const named = files.flatMap((file) => [...read(file).matchAll(/\bstartTool\(\s*['"`]([^'"`]*)/g)].map((m) => m[1]));
    expect(named.filter((name) => !/^[\w-]+$/.test(name))).toEqual([]);
  });

  it('names lsof by its whole path', () => {
    expect(fs.readFileSync('server/listening.ts', 'utf8')).toMatch(/^const LSOF = '\/usr\/sbin\/lsof';$/m);
  });

  it('names ps by its whole path', () => {
    expect(fs.readFileSync('server/listening.ts', 'utf8')).toMatch(/^const PS = '\/bin\/ps';$/m);
  });

  it('gives every browser it launches the PATH of a tool', () => {
    const launches = files.flatMap((file) =>
      [...fs.readFileSync(file, 'utf8').matchAll(/chromium\.launch\w*\(([^\n]*)/g)].map((m) => m[1]),
    );
    expect(launches.length).toBeGreaterThan(0);
    expect(launches.filter((given) => !given.startsWith('browserOptions())'))).toEqual([]);
  });

  it('is seen however it is written', () => {
    for (const code of [
      "import { spawn } from 'node:child_process';",
      "import { type ChildProcess, spawn } from 'child_process';",
      "import * as cp from 'node:child_process';",
      "const cp = await import('node:child_process');",
      "const { exec } = require('child_process');",
      "process.getBuiltinModule('node:child_process').exec('git');",
    ])
      expect(asks(code), code).toBe(true);
    expect(asks("import type { ChildProcess } from 'node:child_process';")).toBe(false);
    const calls = "cp.spawn('git', ['x']); execSync('git status'); exec(LSOF, args); /a/.exec(b);";
    expect(started(calls)).toEqual(["spawn('git',", "execSync('git status')", 'exec(LSOF,']);
    expect(mentions("export { spawn } from 'node:child_process';\nimport { spawn } from 'node:child_process';")).toBe(
      2,
    );
    expect(['a.mjs', 'a.mts', 'a.cjs', 'a.tsx', 'a.test.mts'].filter(isCode)).toEqual([
      'a.mjs',
      'a.mts',
      'a.cjs',
      'a.tsx',
    ]);
  });
});
