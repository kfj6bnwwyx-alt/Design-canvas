import fs from 'node:fs';
import path from 'node:path';
import { describe, expect, it } from 'vitest';

/**
 * What may start a process itself, with the program it starts as it is written there. Anything else goes through
 * `startTool` (tools.ts), or a repository's `node_modules/.bin/git` could be what runs.
 */
const MAY: Record<string, { starts: string; why: string }> = {
  'server/tools.ts': { starts: 'findTool(bin) ?? nowhere(bin)', why: 'the one way in for a tool' },
  'server/devServer.ts': { starts: 'command.runner', why: "the project's own script, with the PATH it needs" },
  'server/alsoScripts.ts': { starts: 'runner', why: "the project's own script, with the PATH it needs" },
  'server/listening.ts': { starts: 'LSOF', why: 'named by its whole path' },
};

const files = ['server', 'adapters', 'bin', 'src'].flatMap((folder) =>
  fs
    .readdirSync(folder, { recursive: true, encoding: 'utf8' })
    .map((name) => path.posix.join(folder, name.split(path.sep).join('/')))
    .filter((file) => /\.[jt]sx?$/.test(file) && !/\.(?:test|testing)\.tsx?$/.test(file)),
);

/** Node's module that starts them, however it is asked for; its types alone start nothing. */
const ASKS = /(?:\bfrom|\bimport|\brequire|\bgetBuiltinModule)\s*\(?\s*['"`](?:node:)?(?:child_process|cluster)['"`]/;
const asks = (code: string) => ASKS.test(code.replace(/^import type .*$/gm, ''));

/** The first argument of each call that starts one. */
const started = (code: string) =>
  [...code.matchAll(/(?<![.\w])(?:spawn|spawnSync|exec|execSync|execFile|execFileSync|fork)\(([^,]+),/g)].map((m) =>
    m[1].trim(),
  );

describe('what starts a process', () => {
  it('is the resolver, and the few that have to be otherwise', () => {
    expect(files.filter((file) => asks(fs.readFileSync(file, 'utf8'))).sort()).toEqual(Object.keys(MAY).sort());
  });

  it.each(Object.entries(MAY))('%s starts only what it may', (file, { starts }) => {
    expect(started(fs.readFileSync(file, 'utf8'))).toEqual([starts]);
  });

  it('names lsof by its whole path', () => {
    expect(fs.readFileSync('server/listening.ts', 'utf8')).toMatch(/^const LSOF = '\/usr\/sbin\/lsof';$/m);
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
    expect(started("spawn('git', ['x']); execFile(LSOF, args);")).toEqual(["'git'", 'LSOF']);
  });
});
