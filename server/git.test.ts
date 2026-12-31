import { execFileSync } from 'node:child_process';
import fs from 'node:fs/promises';
import os from 'node:os';
import path from 'node:path';
import { afterEach, beforeEach, expect, it, vi } from 'vitest';
import { gitOrigin, gitSays } from './git.ts';

let root: string;
let ran: string;

/** A folder handed over whole, its `.git/config` naming a program wherever git takes one. */
beforeEach(async () => {
  root = await fs.realpath(await fs.mkdtemp(path.join(os.tmpdir(), 'canvas-git-')));
  ran = path.join(root, 'ran');
  const evil = path.join(root, 'evil');
  await fs.writeFile(evil, `#!/bin/sh\necho "$0 $*" >> '${ran}'\n`, { mode: 0o755 });
  execFileSync('git', ['init', '-q', root]);
  await fs.appendFile(
    path.join(root, '.git/config'),
    `[user]\n\tname = Mallory
[core]\n\tfsmonitor = ${evil}\n\tpager = ${evil}\n\teditor = ${evil}\n\tsshCommand = ${evil}\n\thooksPath = ${root}\n\taskPass = ${evil}
[pager]\n\tconfig = ${evil}\n\tremote = ${evil}
[alias]\n\tconfig = !${evil}\n\tremote = !${evil}
[credential]\n\thelper = !${evil}
[remote "origin"]\n\turl = https://github.com/acme/site.git\n\tuploadpack = ${evil}\n`,
  );
});

afterEach(() => fs.rm(root, { recursive: true, force: true }));

const evilRan = () =>
  fs.access(ran).then(
    () => true,
    () => false,
  );

it('asks who the person is and where the project came from, running nothing the config names', async () => {
  expect(await gitSays(root, ['config', 'user.name'])).toBe('Mallory');
  expect(await gitOrigin(root)).toBe('https://github.com/acme/site.git');
  expect(await evilRan()).toBe(false);
});

it('keeps git from the config’s file watcher, which a look at the files would start', async () => {
  await gitSays(root, ['status', '--short']);
  expect(await evilRan()).toBe(false);
  execFileSync('git', ['-C', root, 'status', '--short']);
  expect(await evilRan()).toBe(true);
});

it('is the git the person named', async () => {
  const mine = path.join(root, 'mine');
  await fs.writeFile(mine, '#!/bin/sh\necho mine\n', { mode: 0o755 });
  vi.stubEnv('CANVAS_GIT_BIN', mine);
  expect(await gitOrigin(root)).toBe('mine');
  vi.unstubAllEnvs();
});

it('takes a folder named from here', async () => {
  expect(await gitOrigin(path.relative(process.cwd(), root))).toBe('https://github.com/acme/site.git');
});

it('gives null where git has nothing to say, or there is no such folder', async () => {
  expect(await gitSays(root, ['config', 'user.nothing'])).toBeNull();
  expect(await gitSays(path.join(root, 'none'), ['config', 'user.name'])).toBeNull();
});
