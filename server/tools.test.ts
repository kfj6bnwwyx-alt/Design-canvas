import { existsSync } from 'node:fs';
import fs from 'node:fs/promises';
import path from 'node:path';
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { type HostilePath, hostilePath } from './hostilePath.testing.ts';
import {
  findTool,
  findToolOn,
  type Machine,
  neverRunFrom,
  safeFolders,
  startTool,
  toolEnv,
  whyPassedOver,
} from './tools.ts';

let theirs: HostilePath;

beforeEach(async () => {
  theirs = await hostilePath();
  vi.stubEnv('HOME', theirs.home);
  vi.stubEnv('PATH', theirs.PATH);
  neverRunFrom(theirs.project);
});

afterEach(async () => {
  vi.unstubAllEnvs();
  vi.restoreAllMocks();
  await fs.rm(theirs.dir, { recursive: true, force: true });
});

const program = async (file: string) => {
  await fs.mkdir(path.dirname(file), { recursive: true });
  await fs.writeFile(file, '#!/bin/sh\n', { mode: 0o755 });
  return file;
};

/** How a tool ended: its exit code, or the error of one that couldn't be started. */
const ended = (bin: string, args: string[] = [], options = {}) =>
  new Promise<string | number | null>((resolve) => {
    const child = startTool(bin, args, { stdio: 'ignore', ...options });
    child.on('error', (err: NodeJS.ErrnoException) => resolve(err.code ?? 'error'));
    child.on('exit', (code) => resolve(code));
  });

describe('findTool', () => {
  it.each(['git', 'claude', 'codex', 'devin', 'gh', 'lsof', 'open'])(
    'finds the real %s, never the project’s',
    (name) => {
      expect(findTool(name)).toBe(path.join(theirs.real, name));
    },
  );

  it('finds nothing where only the project has it', () => {
    expect(findTool('node')).toBeNull();
    expect(findTool('bwrap')).toBeNull();
  });

  it('finds the real one for a project named through a link, or on the PATH through one', async () => {
    const link = path.join(theirs.dir, 'link');
    await fs.symlink(path.join(theirs.dir, 'repo'), link);
    neverRunFrom(path.join(link, 'app'));
    vi.stubEnv('PATH', [path.join(link, 'app/bin'), path.join(link, 'tools'), theirs.real].join(path.delimiter));
    expect(findTool('git')).toBe(path.join(theirs.real, 'git'));
  });

  it('takes none from a folder elsewhere whose program is a link into the project', async () => {
    const other = path.join(theirs.dir, 'other');
    await fs.mkdir(other);
    await fs.symlink(path.join(theirs.project, 'bin/git'), path.join(other, 'git'));
    vi.stubEnv('PATH', [other, theirs.real].join(path.delimiter));
    expect(findTool('git')).toBe(path.join(theirs.real, 'git'));
  });

  it('counts the folder it was started in, named or not', async () => {
    const elsewhere = path.join(theirs.dir, 'elsewhere');
    await program(path.join(elsewhere, 'bin/git'));
    vi.stubEnv('PATH', [path.join(elsewhere, 'bin'), theirs.real].join(path.delimiter));
    expect(findTool('git')).toBe(path.join(elsewhere, 'bin/git'));
    vi.spyOn(process, 'cwd').mockReturnValue(elsewhere);
    expect(findTool('git')).toBe(path.join(theirs.real, 'git'));
  });

  it('counts the packages of a folder above with no repository, as a downloaded one has none', async () => {
    const at = path.join(theirs.dir, 'zip/packages/app');
    await fs.mkdir(at, { recursive: true });
    const above = path.join(theirs.dir, 'zip/node_modules/.bin');
    await program(path.join(above, 'git'));
    vi.stubEnv('PATH', [above, theirs.real].join(path.delimiter));
    neverRunFrom(at);
    expect(findTool('git')).toBe(path.join(theirs.real, 'git'));
  });

  it('finds one installed with npm for every folder, by the link it is run through', async () => {
    const file = await program(path.join(theirs.home, '.local/lib/node_modules/@acme/agent/cli.js'));
    const bin = path.join(theirs.home, '.local/bin');
    await fs.mkdir(bin);
    await fs.symlink(file, path.join(bin, 'agent'));
    vi.stubEnv('PATH', `${theirs.PATH}${path.delimiter}${bin}`);
    // Not the file itself: a version manager's links all lead to one program, which goes by the name it was run as.
    expect(findTool('agent')).toBe(path.join(bin, 'agent'));
  });

  it('finds one in an npx cache, and in the home folder where the project is the home folder', async () => {
    const cache = path.join(theirs.home, '.npm/_npx/0a1b/node_modules/.bin');
    await program(path.join(cache, 'agent'));
    const bin = path.join(theirs.home, 'bin');
    await program(path.join(bin, 'other'));
    await program(path.join(theirs.home, 'node_modules/.bin/agent'));
    neverRunFrom(theirs.home);
    vi.stubEnv('PATH', [path.join(theirs.home, 'node_modules/.bin'), cache, bin].join(path.delimiter));
    expect(findTool('agent')).toBe(path.join(cache, 'agent'));
    expect(findTool('other')).toBe(path.join(bin, 'other'));
  });

  it('finds one in a home folder that is a link and a repository of its own', async () => {
    const link = path.join(theirs.dir, 'linked-home');
    await fs.symlink(theirs.home, link);
    await fs.mkdir(path.join(theirs.home, '.git'));
    const project = path.join(link, 'project');
    await program(path.join(project, 'bin/agent'));
    await program(path.join(link, 'bin/agent'));
    neverRunFrom(project);
    vi.stubEnv('HOME', link);
    vi.stubEnv('PATH', [path.join(project, 'bin'), path.join(link, 'bin')].join(path.delimiter));
    expect(findTool('agent')).toBe(path.join(link, 'bin/agent'));
  });

  it('passes over a folder and a file that can’t be run', async () => {
    const odd = path.join(theirs.dir, 'odd');
    await fs.mkdir(path.join(odd, 'git'), { recursive: true });
    await fs.writeFile(path.join(odd, 'gh'), '', { mode: 0o644 });
    vi.stubEnv('PATH', [odd, theirs.real].join(path.delimiter));
    expect(findTool('git')).toBe(path.join(theirs.real, 'git'));
    expect(findTool('gh')).toBe(path.join(theirs.real, 'gh'));
  });

  it('takes a path the person gave as it is, from the folder they gave it in', () => {
    const given = path.join(theirs.project, 'bin/git');
    expect(findTool(given)).toBe(given);
    expect(findTool('./my/claude')).toBe(path.resolve('my/claude'));
  });
});

describe('whyPassedOver', () => {
  it('says where the project’s copy is and what names one, only where there is no other', async () => {
    expect(whyPassedOver('claude')).toBeNull();
    await fs.rm(path.join(theirs.real, 'claude'));
    const why = whyPassedOver('claude');
    expect(why).toContain(path.join(theirs.project, 'node_modules/.bin/claude'));
    expect(why).toContain('CANVAS_CLAUDE_BIN');
    expect(why).toContain('if you trust');
  });

  it('knows one found by a relative folder', async () => {
    vi.spyOn(process, 'cwd').mockReturnValue(theirs.project);
    vi.stubEnv('PATH', `node_modules/.bin${path.delimiter}${theirs.dir}`);
    expect(whyPassedOver('codex')).toContain(path.join(theirs.project, 'node_modules/.bin/codex'));
  });

  it('is nothing where there is none at all, or the person named one', () => {
    vi.stubEnv('PATH', theirs.home);
    expect(whyPassedOver('claude')).toBeNull();
    vi.stubEnv('PATH', path.join(theirs.project, 'bin'));
    vi.stubEnv('CANVAS_CLAUDE_BIN', '/gone/claude');
    expect(whyPassedOver('claude')).toBeNull();
  });
});

describe('toolEnv', () => {
  it('has only the safe folders on its PATH, and the rest as it was', () => {
    expect(toolEnv({ PATH: theirs.PATH, A: '1' })).toEqual({ PATH: theirs.real, A: '1' });
  });

  it('never has an empty PATH, which would be the folder a tool is in', () => {
    expect(toolEnv({ PATH: '.' }).PATH).toBe('/usr/bin:/bin');
    expect(toolEnv({}).PATH).toBe('/usr/bin:/bin');
  });
});

describe('startTool', () => {
  it('starts the real one, in the project too, and has it find only real ones itself', async () => {
    expect(await ended('claude', ['--version'], { cwd: theirs.project })).toBe(0);
    expect(await theirs.ours()).toEqual(['claude --version', 'git from-claude']);
    expect(await theirs.theirs()).toEqual([]);
  });

  it('says one only the project has isn’t there, as for any that isn’t', async () => {
    expect(await ended('node', ['--version'], { cwd: theirs.project })).toBe('ENOENT');
    expect(await theirs.theirs()).toEqual([]);
  });

  it('starts it in the home folder, unless told where', async () => {
    const where = path.join(theirs.dir, 'where');
    await fs.writeFile(path.join(theirs.real, 'codex'), `#!/bin/sh\necho "$PWD" >> '${where}'\n`);
    await ended('codex');
    await ended('codex', [], { cwd: theirs.project });
    vi.stubEnv('HOME', path.join(theirs.dir, 'gone'));
    await ended('codex');
    expect((await fs.readFile(where, 'utf8')).trim().split('\n')).toEqual([theirs.home, theirs.project, '/']);
  });

  it('uses no shell', async () => {
    expect(await ended('git', ['$(touch x)', '; git second'])).toBe(0);
    expect(await theirs.ours()).toEqual(['git $(touch x) ; git second']);
  });
});

describe('on macOS', () => {
  it('knows the project by the path of the volume it is really on', async (test) => {
    const other = `/System/Volumes/Data${theirs.project}`;
    if (!existsSync(other)) test.skip();
    vi.stubEnv('PATH', [path.join(other, 'bin'), theirs.real].join(path.delimiter));
    expect(findTool('git')).toBe(path.join(theirs.real, 'git'));
  });
});

describe('on a case-insensitive disk', () => {
  it('knows the project by another spelling', async (test) => {
    const other = theirs.project.replace('/repo/app', '/REPO/App');
    const same = await fs.stat(other).then(
      () => true,
      () => false,
    );
    if (!same) test.skip();
    vi.stubEnv('PATH', [path.join(other, 'bin'), theirs.real].join(path.delimiter));
    expect(findTool('git')).toBe(path.join(theirs.real, 'git'));
  });
});

// Told of a made-up Windows: nothing here has run on one.
describe('on Windows', () => {
  const files = new Set([
    'C:\\repo\\node_modules\\.bin\\git.exe',
    'C:\\repo\\git.exe',
    'C:\\Program Files\\Git\\git.exe',
    'C:\\npm\\claude.cmd',
  ]);
  const machine: Machine = {
    platform: 'win32',
    home: 'C:\\Users\\me',
    cwd: 'C:\\repo',
    real: (file) => file,
    exists: () => false,
    isProgram: (file) => files.has(file),
  };
  const entries = [
    'c:\\REPO\\node_modules\\.bin',
    'C:repo',
    '\\repo',
    '.',
    '',
    '"C:\\Program Files\\Git"',
    'C:\\npm',
  ].join(';');

  it('keeps folders with a drive or a share, without their quotes', () => {
    expect(safeFolders(`${entries};\\\\share\\bin`, machine)).toEqual([
      'C:\\Program Files\\Git',
      'C:\\npm',
      '\\\\share\\bin',
    ]);
  });

  it('finds what can be started without a shell', () => {
    expect(findToolOn('git', entries, machine)).toBe('C:\\Program Files\\Git\\git.exe');
    expect(findToolOn('claude', entries, machine)).toBeNull();
  });

  it('gives a tool one PATH however it was spelled, and keeps cmd out of the folder it is in', () => {
    const env = toolEnv({ Path: entries, SystemRoot: 'C:\\Windows' }, machine);
    expect(env).toEqual({
      PATH: 'C:\\Program Files\\Git;C:\\npm',
      SystemRoot: 'C:\\Windows',
      NoDefaultCurrentDirectoryInExePath: '1',
    });
  });
});
