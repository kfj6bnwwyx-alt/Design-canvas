import fs from 'node:fs/promises';
import os from 'node:os';
import path from 'node:path';
import { afterEach, beforeEach, describe, expect, it } from 'vitest';
import { Approvals } from './approvals.ts';
import { DENIED_BY_RULE, denyNotice, denyRule, NO_RULES, personalDenyRules } from './denyRules.ts';

let home: string;
let root: string;

beforeEach(async () => {
  home = await fs.realpath(await fs.mkdtemp(path.join(os.tmpdir(), 'canvas-deny-home-')));
  root = path.join(home, 'work', 'app');
  await fs.mkdir(root, { recursive: true });
});
afterEach(() => fs.rm(home, { recursive: true, force: true }));

const refuses = (rule: string, tool: string, input: Record<string, unknown> = {}) =>
  denyRule(rule, { root, home })?.(tool, input) ?? false;
const bash = (rule: string, command: string) => refuses(rule, 'Bash', { command });
const file = (rule: string, tool: string, file_path: string) => refuses(rule, tool, { file_path });

describe('a rule for a whole tool', () => {
  it.each([
    ['WebSearch', 'WebSearch'],
    ['WebSearch(*)', 'WebSearch'],
    ['WebSearch()', 'WebSearch'],
    ['*', 'Anything'],
    ['Edit', 'Write'],
    ['Write', 'NotebookEdit'],
    ['Read', 'Grep'],
    ['mcp__files', 'mcp__files__remove'],
    ['mcp__files__*', 'mcp__files__remove'],
    ['mcp__*__remove', 'mcp__files__remove'],
  ])('%s refuses %s', (rule, tool) => expect(refuses(rule, tool, { file_path: 'a.ts' })).toBe(true));

  it.each([
    ['WebSearch', 'WebFetch'],
    ['Edit', 'Read'],
    ['mcp__files', 'mcp__filesystem__remove'],
  ])('%s leaves %s', (rule, tool) => expect(refuses(rule, tool)).toBe(false));

  it('refuses all a tool does for a rule about it that can’t be read', () => {
    for (const rule of ['Bash(run_in_background:true)', 'Bash(rm', 'Bash rm'])
      expect(bash(rule, 'ls'), rule).toBe(true);
    for (const rule of ['Edit(src/{a,b}.ts)', 'Edit(src/[ab].ts)', 'Edit(../x)', 'Edit(!src)', 'Write(~other/x)'])
      expect(file(rule, 'Edit', 'README.md'), rule).toBe(true);
    expect(refuses('WebFetch(https://a.example)', 'WebFetch', { url: 'https://b.example' })).toBe(true);
    expect(refuses('Agent(model:big)', 'Agent')).toBe(true);
  });

  it('is nothing for text that names no tool', () => {
    expect(denyRule('', { root, home })).toBeNull();
    expect(denyRule('(rm *)', { root, home })).toBeNull();
  });
});

describe('a rule for commands', () => {
  it.each([
    ['Bash(rm *)', 'rm -rf dist'],
    ['Bash(rm *)', 'rm'],
    ['Bash(rm:*)', 'cd x && rm -rf dist'],
    ['Bash(rm:*)', 'echo $(/bin/rm x)'],
    ['Bash(rm *)', "'r'm x"],
    ['Bash(rm *)', 'RM x'],
    ['Bash(git push *)', 'git  \\\n push origin'],
    ['Bash(git * main)', 'git push origin main'],
    ['Bash(npm run build)', 'npm run build -- --watch'],
    ['Bash(* --force)', 'git push --force'],
    ['Bash(ls*)', 'lsof'],
  ])('%s refuses %s', (rule, command) => expect(bash(rule, command)).toBe(true));

  it.each([
    ['Bash(rm *)', 'npm run format'],
    ['Bash(rm *)', 'rmdir x'],
    ['Bash(git push *)', 'git pull'],
    ['Bash(git * main)', 'git status'],
  ])('%s leaves %s', (rule, command) => expect(bash(rule, command)).toBe(false));

  it('holds for any tool that runs one', () => {
    expect(refuses('Bash(rm *)', 'Monitor', { command: 'rm x' })).toBe(true);
    expect(refuses('Bash', 'Monitor', { command: 'ls' })).toBe(true);
    expect(refuses('Bash(rm *)', 'Bash')).toBe(true);
  });

  it('takes no time over a long command and a rule full of wildcards', () => {
    const started = process.cpuUsage().user;
    expect(bash(`Bash(${'a*'.repeat(50)}b)`, 'a'.repeat(200_000))).toBe(false);
    expect((process.cpuUsage().user - started) / 1000).toBeLessThan(2000);
  });
});

describe('a rule for files', () => {
  it('matches a name at any depth, a folder with all in it, and wildcards', () => {
    expect(file('Edit(secrets.ts)', 'Edit', 'src/deep/secrets.ts')).toBe(true);
    expect(file('Edit(src/keys)', 'Write', 'src/keys/a/b.ts')).toBe(true);
    expect(file('Edit(./src/**/*.css)', 'Edit', path.join(root, 'src/a/b/c.css'))).toBe(true);
    expect(file('Edit(src/**)', 'Edit', 'src/a.ts')).toBe(true);
    expect(file('Edit(./src/*.css)', 'Edit', 'lib/a.css')).toBe(false);
    expect(file('Edit(secrets.ts)', 'Edit', 'src/secret.ts')).toBe(false);
  });

  it('starts from the disk, the home, or, for one slash, the project and the settings’ folder alike', () => {
    expect(file(`Edit(/${root}/a.ts)`, 'Edit', 'a.ts')).toBe(true);
    expect(file('Edit(~/work/**)', 'Edit', 'a.ts')).toBe(true);
    expect(file('Edit(/a.ts)', 'Edit', 'a.ts')).toBe(true);
    expect(file('Edit(/a.ts)', 'Edit', path.join(home, '.claude/a.ts'))).toBe(true);
    expect(file('Edit(/a.ts)', 'Edit', 'src/a.ts')).toBe(false);
  });

  it('goes by where a link leads, and refuses one that leads nowhere yet', async () => {
    await fs.mkdir(path.join(root, 'private'));
    await fs.symlink(path.join(root, 'private'), path.join(root, 'open'));
    await fs.symlink(path.join(root, 'nowhere'), path.join(root, 'dangling'));
    expect(file('Edit(./private/**)', 'Edit', 'open/a.ts')).toBe(true);
    expect(file('Edit(./private/**)', 'Write', 'dangling')).toBe(true);
    expect(file('Edit(./private/**)', 'Edit', 'src/../private/a.ts')).toBe(true);
  });

  it('refuses changing what may not be read, a search that could reach it, and a command that names it', () => {
    expect(file('Read(.env)', 'Read', '.env')).toBe(true);
    expect(file('Read(.env)', 'Edit', '.env')).toBe(true);
    expect(refuses('Read(.env)', 'Grep', { pattern: 'x', path: 'src' })).toBe(true);
    expect(bash('Read(.env)', 'cat "./.env" | head')).toBe(true);
    expect(bash('Read(~/.ssh/**)', 'cat ~/.ssh/config')).toBe(true);
    expect(bash('Read(.env)', 'cat README.md')).toBe(false);
    expect(file('Edit(a.ts)', 'Read', 'a.ts')).toBe(false);
    expect(refuses('Edit(a.ts)', 'Edit')).toBe(true);
  });
});

describe('a rule for paths, for a change of more than one', () => {
  const listed = (rule: string, ...changes: object[]) => refuses(rule, 'Edit', { changes });
  const edit = { kind: 'edit', path: 'src/a.ts' };

  it('is held to every file it names, both ends of a move among them', () => {
    const rule = 'Edit(secrets.ts)';
    expect(listed(rule, edit, { kind: 'move', path: 'src/b.ts', to: 'secrets.ts' })).toBe(true);
    expect(listed(rule, { kind: 'move', path: 'secrets.ts', to: 'src/b.ts' })).toBe(true);
    expect(listed(rule, edit, { kind: 'delete', path: 'secrets.ts' })).toBe(true);
    expect(listed('Read(secrets.ts)', edit, { kind: 'delete', path: 'secrets.ts' })).toBe(true);
    expect(refuses(rule, 'Edit', { file_path: 'src/a.ts', move_path: 'secrets.ts' })).toBe(true);
    expect(refuses(rule, 'Bash', { command: 'ls', changes: [{ kind: 'delete', path: 'secrets.ts' }] })).toBe(true);
    expect(listed(rule, edit, { kind: 'move', path: 'src/b.ts', to: 'src/c.ts' })).toBe(false);
  });

  it('refuses one that could reach a file it doesn’t name', async () => {
    await fs.mkdir(path.join(root, 'config'));
    const rule = 'Edit(config/keys.ts)';
    expect(listed(rule, edit, { kind: 'other', path: null })).toBe(true);
    expect(listed(rule, { kind: 'move', path: 'src/b.ts', to: null })).toBe(true);
    expect(listed(rule, { kind: 'folder', path: 'src' })).toBe(true);
    expect(listed(rule, { kind: 'move', path: 'config', to: 'src/config' })).toBe(true);
  });
});

describe('a rule for a site', () => {
  it('refuses a fetch from it and under it, and a command’s request to reach it', () => {
    const rule = 'WebFetch(domain:evil.example)';
    expect(refuses(rule, 'WebFetch', { url: 'https://evil.example/x' })).toBe(true);
    expect(refuses(rule, 'WebFetch', { url: 'https://a.EVIL.example./x' })).toBe(true);
    expect(refuses(rule, 'SandboxNetworkAccess', { host: 'evil.example' })).toBe(true);
    expect(refuses(rule, 'WebFetch', { url: 'not an address' })).toBe(true);
    expect(refuses(rule, 'WebFetch', { url: 'https://notevil.example' })).toBe(false);
    expect(refuses('WebFetch(domain:*.evil.example)', 'WebFetch', { url: 'https://a.evil.example' })).toBe(true);
  });
});

describe('personalDenyRules', () => {
  const write = async (at: string, text: string) => {
    await fs.mkdir(path.join(at, '.claude'), { recursive: true });
    await fs.writeFile(path.join(at, '.claude', 'settings.json'), text);
  };
  const settings = (deny: unknown) => JSON.stringify({ permissions: { deny, allow: ['Bash(ls)'] } });

  it('reads the home’s settings file alone, never the project’s or a local one', async () => {
    await write(root, settings(['WebSearch']));
    await fs.mkdir(path.join(home, '.claude'), { recursive: true });
    await fs.writeFile(path.join(home, '.claude', 'settings.local.json'), settings(['WebSearch']));
    expect(personalDenyRules(root, home).count).toBe(0);
    await write(home, `\uFEFF${settings(['Bash(rm *)', 'WebFetch', 7, ''])}`);
    const rules = personalDenyRules(root, home);
    expect(rules.count).toBe(2);
    expect(rules.refuses('WebFetch', {})).toBe(true);
    expect(rules.refuses('WebSearch', {})).toBe(false);
  });

  it('is no rules, and no error, for a file that is missing, broken or says something else', async () => {
    expect(personalDenyRules(root, home).count).toBe(0);
    for (const text of ['{', '[]', 'null', '{"permissions":[]}', settings('Bash'), settings({ a: 1 })]) {
      await write(home, text);
      expect(personalDenyRules(root, home).count, text).toBe(0);
    }
    await fs.rm(path.join(home, '.claude', 'settings.json'));
    await fs.mkdir(path.join(home, '.claude', 'settings.json'));
    expect(personalDenyRules(root, home).count).toBe(0);
  });

  it('refuses before a draft’s change, or a yes for the run, could allow it, and asks nobody', async () => {
    await write(home, settings(['Bash(grep *)', 'Edit(.canvas/drafts/**)']));
    const approvals = new Approvals(
      root,
      () => {},
      undefined,
      () => true,
    );
    const draft = { file_path: '.canvas/drafts/a.html', content: 'x' };
    expect(await approvals.of('r1', NO_RULES).request('Write', draft)).toMatchObject({ behavior: 'allow' });
    approvals.endRun('r1', 'over');
    approvals.release('r1');
    const run = approvals.of('r2', personalDenyRules(root, home));
    const no = { behavior: 'deny', message: DENIED_BY_RULE };
    expect(await run.request('Write', draft)).toEqual(no);
    const first = run.request('Bash', { command: 'ls' }, undefined, true);
    approvals.answer(approvals.list()[0].id, true, true);
    await first;
    expect(await run.request('Bash', { command: 'pwd' }, undefined, true)).toMatchObject({ behavior: 'allow' });
    expect(await run.request('Bash', { command: 'grep x y' }, undefined, true)).toEqual(no);
    expect(approvals.list()).toEqual([]);
  });
});

describe('denyNotice', () => {
  it('says how many, and nothing for none', () => {
    expect(denyNotice(0)).toBeNull();
    expect(denyNotice(1)).toMatch(/^1 of your own Claude Code deny rules applies /);
    expect(denyNotice(3)).toMatch(/^3 of your own Claude Code deny rules apply /);
  });
});
