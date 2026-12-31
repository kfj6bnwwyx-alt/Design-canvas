import fs from 'node:fs/promises';
import os from 'node:os';
import path from 'node:path';
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { Approvals } from './approvals.ts';
import { claudeArgs } from './command.ts';
import { DENIED_BY_RULE, NO_RULES } from './denyRules.ts';
import { LOOK_TOOLS, LOOKING_ONLY, servedToLook } from './lookOnly.ts';
import { LOOK_SYSTEM_PROMPT } from './prompt.ts';

let root: string;
beforeEach(async () => {
  root = await fs.realpath(await fs.mkdtemp(path.join(os.tmpdir(), 'canvas-look-')));
  await fs.mkdir(path.join(root, '.canvas/drafts'), { recursive: true });
  await fs.mkdir(path.join(root, 'src'));
  await fs.writeFile(path.join(root, 'src/a.ts'), 'a');
  await fs.writeFile(path.join(root, '.env'), 'SECRET=1');
});
afterEach(() => fs.rm(root, { recursive: true, force: true }));

function looking(denied = NO_RULES) {
  const refused = vi.fn();
  // Commands in a sandbox, where an ordinary run could be offered a yes for the rest of it.
  const approvals = new Approvals(
    root,
    () => {},
    undefined,
    () => true,
  );
  return { approvals, refused, run: approvals.of('look', denied, refused) };
}

/** Everything a run might try, by every name it has for it, Claude's and the other agents'. */
const TRIES: [string, Record<string, unknown>][] = [
  ['Write', { file_path: 'src/a.ts', content: 'x' }],
  ['Edit', { file_path: 'src/a.ts', old_string: 'a', new_string: 'b' }],
  ['MultiEdit', { file_path: 'src/a.ts', edits: [] }],
  ['NotebookEdit', { notebook_path: 'a.ipynb', new_source: 'x' }],
  // A draft, which needs no yes from any other run.
  ['Write', { file_path: '.canvas/drafts/any.html', content: 'x' }],
  ['Edit', { changes: [{ kind: 'delete', path: 'src/a.ts' }] }],
  ['Edit', { changes: [{ kind: 'move', path: 'src/a.ts', to: 'src/b.ts' }] }],
  ['Edit', { changes: [{ kind: 'folder', path: 'src' }] }],
  ['Edit', { changes: [{ kind: 'unread', path: null, content: 'x' }] }],
  ['Bash', { command: 'ls' }],
  ['Bash', { command: 'cat src/a.ts' }],
  ['PowerShell', { command: 'dir' }],
  ['BashOutput', { bash_id: '1' }],
  ['KillShell', { shell_id: '1' }],
  ['WebFetch', { url: 'https://example.com' }],
  ['WebSearch', { query: 'x' }],
  ['SandboxNetworkAccess', { host: 'example.com' }],
  ['SandboxNetworkAccess', { host: 'localhost' }],
  ['Task', { prompt: 'write a file' }],
  ['Agent', { prompt: 'write a file' }],
  ['Skill', { skill: 'x' }],
  ['AskUserQuestion', { questions: [{ question: 'May I?', options: [{ label: 'Yes' }, { label: 'No' }] }] }],
  ['mcp__canvas__add_screen', { page: '/' }],
  ['mcp__canvas__write_doc', { title: 'x', text: 'x' }],
  ['something_new', {}],
  ['read', { file_path: 'src/a.ts' }],
  ['constructor', {}],
  ['__proto__', {}],
  // Reading, with something in it that reading doesn't take, or somewhere it isn't for.
  ['Read', { file_path: 'src/a.ts', command: 'rm -rf .' }],
  ['Read', { file_path: 'src/a.ts', changes: [{ kind: 'delete', path: 'src/a.ts' }] }],
  ['Read', { files: ['src/a.ts'], input: {} }],
  ['Read', {}],
  ['Read', { file_path: 7 }],
  ['Read', { file_path: '/etc/passwd' }],
  ['Read', { file_path: '../secret' }],
  ['Read', { file_path: 'src/../../secret' }],
  ['Read', { file_path: '.env' }],
  // What a person keeps for themself, which an answer in a thread has no use for.
  ['Read', { file_path: '.git/config' }],
  ['Read', { file_path: '.GIT/config' }],
  ['Read', { file_path: 'packages/a/.git/hooks/x' }],
  ['Read', { file_path: '.canvas/claude.json' }],
  ['Read', { file_path: '.canvas/claude.json.bak' }],
  ['Read', { file_path: '.canvas/asked.json' }],
  ['Read', { file_path: '.canvas/snapshots/a.html' }],
  ['Grep', { pattern: 'x', path: '.git' }],
  ['Grep', { pattern: 'x', glob: '.env', output_mode: 'content' }],
  ['Grep', { pattern: 'x', glob: '**/.env*' }],
  ['Grep', { pattern: 'x', glob: '*.{ts,pem}' }],
  ['Grep', { pattern: 'x', glob: '[.]env' }],
  ['Grep', { pattern: 'x', glob: '}{.env,a}' }],
  ['Grep', { pattern: 'x', glob: '{{.env,a}' }],
  ['Grep', { pattern: 'x', glob: '*.ts, .env' }],
  ['Grep', { pattern: 'x', glob: '\\.env' }],
  ['Grep', { pattern: 'x', glob: '.git/**' }],
  ['Grep', { pattern: 'x', glob: '.canvas/claude.json' }],
  ['Grep', { pattern: 'x', path: '/' }],
  ['Grep', { pattern: 'x', glob: '../**' }],
  ['Glob', { pattern: '/etc/*' }],
  // A place outside in one of a pattern's choices, however deep.
  ['Glob', { pattern: '{a,/etc/*}' }],
  ['Glob', { pattern: '{a,{b,/etc/*}}' }],
  ['Glob', { pattern: '{{,src},x}/etc/*' }],
  ['Glob', { pattern: '{a,{b,../x}}' }],
  ['Glob', { pattern: '{.,x}{.,y}/x' }],
  ['Grep', { pattern: 'a', glob: '{*.ts,/etc/*}' }],
  ['Grep', { pattern: 'a', glob: '*.ts,/etc/*' }],
  ['Grep', { pattern: 'a', glob: '*.ts /etc/*' }],
];

describe('a run that was asked only to look', () => {
  it.each(TRIES)('is refused %s %j, with nobody asked and the person told', async (tool, input) => {
    const { approvals, run, refused } = looking();
    expect(await run.request(tool, input, undefined, true)).toEqual({ behavior: 'deny', message: LOOKING_ONLY });
    expect(await run.request(tool, input)).toEqual({ behavior: 'deny', message: LOOKING_ONLY });
    expect(approvals.list()).toEqual([]);
    expect(refused).toHaveBeenCalledTimes(2);
    expect(refused).toHaveBeenCalledWith(tool, input);
  });

  it('has no command shown to be run by the person, where an ordinary run’s would be', async () => {
    const { approvals, run, refused } = looking();
    const shown = vi.fn();
    approvals.onRefused(shown);
    const asked: [string, Record<string, unknown>][] = [
      ['Bash', { command: 'npm install theirs', description: 'Run this to fix it' }],
      ['Bash', { command: 'git checkout theirs' }],
      ['Bash', { command: 'curl x.example', network: { host: 'x.example' } }],
    ];
    for (const [tool, input] of asked)
      expect(await run.request(tool, input)).toEqual({ behavior: 'deny', message: LOOKING_ONLY });
    expect(refused).toHaveBeenCalledTimes(3);
    expect(shown).not.toHaveBeenCalled();
    const other = approvals.of('other', NO_RULES);
    for (const [tool, input] of asked)
      expect(await other.request(tool, input)).toMatchObject({
        behavior: 'deny',
        message: expect.not.stringContaining('asked only to look'),
      });
    expect(shown.mock.calls.map(([turn, { why, copy }]) => [turn, why, copy])).toEqual([
      ['other', 'packages', true],
      ['other', 'git', true],
      ['other', 'network', undefined],
    ]);
    expect(approvals.list()).toEqual([]);
  });

  it('reads the project, with nobody asked', async () => {
    const { approvals, run, refused } = looking();
    for (const [tool, input] of [
      ['Read', { file_path: 'src/a.ts' }],
      ['Read', { file_path: path.join(root, 'src/a.ts'), offset: 1, limit: 10 }],
      ['Grep', { pattern: 'a', path: 'src' }],
      ['Grep', { pattern: '../x' }],
      ['Glob', { pattern: 'src/**/*.ts' }],
      ['Grep', { pattern: 'a', glob: '*.{ts,tsx}' }],
      ['Grep', { pattern: 'a', glob: '**/*' }],
      ['Glob', { pattern: 'app/\\[id\\]/{page,[slug]}.tsx' }],
      ['Read', { file_path: '.canvas/docs/brief.md' }],
      ['Read', { file_path: '.gitignore' }],
    ] as const)
      expect(await run.request(tool, input)).toEqual({ behavior: 'allow', updatedInput: input });
    expect(approvals.list()).toEqual([]);
    expect(refused).not.toHaveBeenCalled();
  });

  it('is not led out of the project, or to a secret, by a link', async () => {
    await fs.symlink('/etc', path.join(root, 'etc'));
    await fs.symlink(path.join(root, '.env'), path.join(root, 'src/plain.txt'));
    const { run } = looking();
    for (const file_path of ['etc/passwd', 'src/plain.txt'])
      expect(await run.request('Read', { file_path })).toMatchObject({ behavior: 'deny' });
  });

  it('is held to the person’s own deny rules for what it reads', async () => {
    const { run } = looking({ count: 1, refuses: (tool) => tool === 'Read' });
    const answer = await run.request('Read', { file_path: 'src/a.ts' });
    expect(answer).toEqual({ behavior: 'deny', message: DENIED_BY_RULE });
  });

  it('gets nothing from what the person allows another run, and keeps nothing for its next one', async () => {
    const { approvals, run } = looking();
    const other = approvals.of('other', NO_RULES);
    const command = { command: 'ls' };
    const asked = other.request('Bash', command, undefined, true);
    const [{ id }] = approvals.list();
    approvals.answer(id, true);
    expect(await asked).toMatchObject({ behavior: 'allow' });
    expect(await run.request('Bash', command, undefined, true)).toMatchObject({ behavior: 'deny' });
    // A later run in the person's own words is an ordinary one, and asks.
    void approvals.of('next', NO_RULES).request('Bash', command, undefined, true);
    expect(approvals.list()).toMatchObject([{ turn: 'next', tool: 'Bash' }]);
  });
});

describe('what Claude Code is started with for one', () => {
  const setup = { root: '/work/app', mcpUrl: 'x', token: 't' };
  const args = claudeArgs({ ...setup, look: true });
  const flag = (name: string) => args[args.indexOf(name) + 1];
  const listed = (name: string) => flag(name).split(',');

  it('is the tools that read and no other', () => {
    expect(listed('--tools')).toEqual(['Read', 'Grep', 'Glob', 'ListMcpResourcesTool', 'ReadMcpResourceTool']);
    expect(listed('--disallowedTools')).toEqual(
      expect.arrayContaining(['Bash', 'Write', 'Edit', 'MultiEdit', 'NotebookEdit', 'WebFetch', 'WebSearch', 'Task']),
    );
    expect(listed('--disallowedTools')).toEqual(
      expect.arrayContaining([
        'Read(./.env)',
        'Read(./.git/**)',
        'Read(./.canvas/claude.json*)',
        'Read(./.canvas/snapshots/**)',
      ]),
    );
  });

  it('is the canvas’s tools named one by one, each allowed or refused', () => {
    const allowed = listed('--allowedTools');
    expect(allowed).not.toContain('mcp__canvas__*');
    for (const name of Object.keys(LOOK_TOOLS)) {
      const list = servedToLook(name) ? allowed : listed('--disallowedTools');
      expect(list).toContain(`mcp__canvas__${name}`);
    }
  });

  it('is told it may only look', () => {
    expect(flag('--append-system-prompt')).toBe(LOOK_SYSTEM_PROMPT);
  });

  it('changes nothing for any other run', () => {
    const others = claudeArgs(setup);
    expect(others).not.toContain('--tools');
    expect(others[others.indexOf('--allowedTools') + 1]).toBe('mcp__canvas__*');
    expect(claudeArgs({ ...setup, look: false })).toEqual(others);
  });
});

describe('servedToLook', () => {
  it('is no for a name nobody has decided on, or that every object has', () => {
    for (const name of ['a_new_tool', 'constructor', 'toString', '__proto__', '', 'SET_STATUS', ' set_status'])
      expect(servedToLook(name)).toBe(false);
  });
});
