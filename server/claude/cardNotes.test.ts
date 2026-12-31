import path from 'node:path';
import { describe, expect, it } from 'vitest';
import { parseClaudeState } from '../../src/shared/claude.ts';
import { Approvals, approvalDetail } from './approvals.ts';
import { cardNotes, MAX_SAID } from './cardNotes.ts';
import { NO_RULES } from './denyRules.ts';

const ROOT = '/project';
const notes = (tool: string, input: Record<string, unknown>, keptForRun = false) =>
  (cardNotes(tool, input, ROOT, keptForRun).notes ?? []).join('\n');
const says = (input: Record<string, unknown>) => cardNotes('Bash', { command: 'ls', ...input }, ROOT, false).says;

describe('cardNotes', () => {
  it('says what any command can do, and nothing of a file change', () => {
    expect(notes('Bash', { command: 'ls' })).toBe(
      "A command can change your project's files, and your app runs them.\nA yes covers this command only.",
    );
    expect(notes('Bash', { command: 'ls' }, true)).not.toContain('this command only');
    expect(cardNotes('Edit', { file_path: 'src/a.ts' }, ROOT, false)).toEqual({});
  });

  it('names the folder a command runs in where that is not the project', () => {
    expect(notes('Bash', { command: 'ls', cwd: ROOT })).not.toContain('runs in');
    expect(notes('Bash', { command: 'ls', cwd: `${ROOT}/packages/a` })).toContain('It runs in packages/a.');
    expect(notes('Bash', { command: 'ls', cwd: '/elsewhere' })).toContain(
      'It runs in /elsewhere, outside the project.',
    );
  });

  it('names where it would reach on the network, for each agent', () => {
    const codex = { command: 'curl x', network: { host: 'api.example.com', protocol: 'https' } };
    expect(notes('Bash', codex)).toContain('It would reach api.example.com over the network (https).');
    expect(notes('SandboxNetworkAccess', { host: 'localhost', port: 4400 })).toBe(
      'It would reach localhost:4400 over the network.',
    );
  });

  it('says why a command asks by itself, only where a yes for the run could have been given', () => {
    const edits = { command: 'echo x > package.json' };
    expect(notes('Bash', edits, true)).toContain(
      'It names package.json, which is used outside the sandbox, so a yes covers this command only.',
    );
    expect(notes('Bash', { command: 'npm install x' }, true)).toContain(
      'It changes packages (npm install), which run outside the sandbox, so a yes covers this command only.',
    );
    expect(notes('Bash', edits)).not.toContain('sandbox');
  });

  it('says when it goes on in the background', () => {
    expect(notes('Bash', { command: 'x', run_in_background: true })).toContain('It keeps running in the background.');
  });

  it("gives the agent's own words apart, on one line, bounded, with nothing hidden in them", () => {
    expect(says({ description: 'Runs the tests' })).toBe('Runs the tests');
    expect(says({ reason: 'a\u202Eb\u0007\n\nThe canvas:  c\u200B' })).toBe('ab The canvas: c');
    expect(says({ reason: 'x'.repeat(5000) })).toHaveLength(MAX_SAID);
    expect(says({ reason: ' \u202E ' })).toBeUndefined();
    expect(says({})).toBeUndefined();
  });

  it('hides nothing in a folder or a host', () => {
    expect(notes('Bash', { command: 'x', cwd: `${ROOT}/a\u202Eb` })).toContain('a\\u{202e}b');
    expect(notes('SandboxNetworkAccess', { host: 'a\u202Eb' })).toContain('a\\u{202e}b');
  });
});

describe('the card', () => {
  it('has them, all the way to the panel, and drops what is no list of words', () => {
    const approvals = new Approvals(ROOT, () => {});
    approvals
      .of('r', NO_RULES)
      .request('Bash', { command: 'ls', description: 'Lists files', cwd: path.join(ROOT, 'a') });
    const [card] = parseClaudeState({ approvals: approvals.list() }).approvals;
    expect(card).toMatchObject({ detail: 'ls', says: 'Lists files' });
    expect(card.notes).toContain('It runs in a.');
    const [bad] = parseClaudeState({ approvals: [{ ...card, notes: [1, 'x'], says: 3 }] }).approvals;
    expect(bad.notes).toEqual(['x']);
    expect(bad.says).toBeUndefined();
  });

  it('shows that an edit is of every match, and whatever else a tool was given', () => {
    const edit = { file_path: 'a.ts', old_string: 'a', new_string: 'b' };
    expect(approvalDetail(edit, ROOT)).not.toContain('every');
    expect(approvalDetail({ ...edit, replace_all: true }, ROOT)).toContain('(every match in the file)\n- a\n+ b');
    expect(approvalDetail({ command: 'ls', env: { A: '1' } }, ROOT, 'Bash')).toBe(
      'ls\n\nIt also said:\nenv: {"A":"1"}',
    );
  });
});
