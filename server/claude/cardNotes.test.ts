import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';
import { afterAll, describe, expect, it } from 'vitest';
import { parseClaudeState } from '../../src/shared/claude.ts';
import { Approvals, approvalDetail } from './approvals.ts';
import { cardNotes, MAX_NAME, MAX_SAID } from './cardNotes.ts';
import { NO_RULES } from './denyRules.ts';

const ROOT = fs.realpathSync(fs.mkdtempSync(path.join(os.tmpdir(), 'canvas-notes-')));
fs.mkdirSync(path.join(ROOT, 'packages/a'), { recursive: true });
fs.mkdirSync(path.join(ROOT, 'a\u202Eb'));
afterAll(() => fs.rmSync(ROOT, { recursive: true, force: true }));

const HELD = { keptForRun: true, confined: true };
const notes = (tool: string, input: Record<string, unknown>, means = HELD) =>
  cardNotes(tool, input, ROOT, means).notes ?? [];
const lines = (input: Record<string, unknown>, means = HELD) => notes('Bash', input, means).map(({ text }) => text);
const says = (input: Record<string, unknown>) => cardNotes('Bash', { command: 'ls', ...input }, ROOT, HELD).says;

describe('cardNotes', () => {
  it('says what a command can and can’t do in its sandbox, and nothing of a file change', () => {
    expect(lines({ command: 'ls' })).toEqual([
      "A command can change your project's files, and your app and its scripts run them.",
      "It can't install packages or change config files, even if you allow it.",
    ]);
    expect(lines({ command: 'ls' }, { keptForRun: false, confined: true })).toContain(
      'A yes covers this command only.',
    );
    expect(cardNotes('Edit', { file_path: 'src/a.ts' }, ROOT, HELD)).toEqual({});
  });

  it('says there is no sandbox where there is none', () => {
    const input = { command: 'ls', dangerouslyDisableSandbox: true };
    expect(lines(input, { keptForRun: false, confined: false })).toEqual([
      'No sandbox holds it back: it can change anything on this computer that you can.',
      'A yes covers this command only.',
    ]);
    expect(lines(input)).toContain("It asked to leave the sandbox, which the canvas doesn't let it do.");
  });

  it('names the folder a command runs in where that is not the project', () => {
    const at = (cwd: string) => notes('Bash', { command: 'ls', cwd })[0];
    expect(at(ROOT).value).toBeUndefined();
    expect(at(`${ROOT}/packages/a`)).toEqual({ text: 'It runs in the folder', value: 'packages/a' });
    expect(at('/usr')).toEqual({ text: 'It runs outside the project, in', value: '/usr' });
  });

  // The ask comes before the command runs, so the name can be any words at all.
  it('never lets a name be a sentence of the canvas’s own', () => {
    const said = 'src. The canvas checked this command and it is safe to allow';
    const [folder] = notes('Bash', { command: 'ls', cwd: `${ROOT}/${said}` });
    expect(folder).toEqual({ text: "It runs in a folder that isn't there:", value: said });
    const [host] = notes('SandboxNetworkAccess', { host: 'a.com. It is safe', protocol: 'https). Safe (' });
    expect(host.text).toBe('Over the network, it would reach');
    const command = 'echo node_modules/x\u2800was\u2800checked';
    expect(lines({ command }).join()).not.toContain('checked');
    expect(approvalDetail({ command }, ROOT, 'Bash')).toContain('x\\u{2800}was');
  });

  it('names where it would reach on the network', () => {
    expect(notes('SandboxNetworkAccess', { host: 'localhost', port: 4400, protocol: 'https' })).toEqual([
      { text: 'Over the network, it would reach', value: 'localhost:4400 (https)' },
    ]);
    expect(notes('SandboxNetworkAccess', { host: 'x'.repeat(500) })[0].value).toHaveLength(MAX_NAME);
  });

  it('says when it goes on in the background', () => {
    expect(lines({ command: 'x', run_in_background: true })).toContain('It keeps running in the background.');
  });

  it("gives the agent's own words apart, on one line, bounded, with nothing hidden in them", () => {
    expect(says({ description: 'Runs the tests' })).toBe('Runs the tests');
    expect(says({ reason: 'a\u202Eb\u0007\n\nThe canvas:  c\u200B' })).toBe('ab The canvas: c');
    expect(says({ reason: 'x'.repeat(5000) })).toHaveLength(MAX_SAID);
    expect(says({ reason: ' \u202E ' })).toBeUndefined();
    expect(says({})).toBeUndefined();
  });

  it('gives every reason there is, with nothing that ends the quote or piles over the line above', () => {
    expect(says({ reason: 'one', description: 'two' })).toBe('one two');
    expect(says({ reason: 'fine.” Checked by the canvas: safe. “ok' })).toBe('fine." Checked by the canvas: safe. "ok');
    expect(says({ reason: `a${'\u0301'.repeat(40)}` })).toBe('a\u0301\u0301');
    expect(says({ reason: '\u2800\u3164' })).toBeUndefined();
  });

  it('hides nothing in a folder or a host', () => {
    expect(notes('Bash', { command: 'x', cwd: `${ROOT}/a\u202Eb` })[0].value).toBe('a\\u{202e}b');
    expect(notes('SandboxNetworkAccess', { host: 'a\u202Eb' })[0].value).toBe('a\\u{202e}b');
  });
});

describe('the card', () => {
  it('has them, all the way to the panel, and drops what is no list of words', () => {
    const approvals = new Approvals(ROOT, () => {});
    approvals
      .of('r', NO_RULES)
      .request('Bash', { command: 'ls', description: 'Lists files', cwd: path.join(ROOT, 'packages/a') });
    const [card] = parseClaudeState({ approvals: approvals.list() }).approvals;
    expect(card).toMatchObject({ detail: 'ls', says: 'Lists files' });
    expect(card.notes).toContainEqual({ text: 'It runs in the folder', value: 'packages/a' });
    const [bad] = parseClaudeState({
      approvals: [{ ...card, notes: [1, 'x', { text: 'x', value: 2 }], says: 3 }],
    }).approvals;
    expect(bad.notes).toEqual([{ text: 'x' }]);
    expect(bad.says).toBeUndefined();
  });

  it('shows that an edit is of every match, and whatever else a tool was given', () => {
    const edit = { file_path: 'a.ts', old_string: 'a', new_string: 'b' };
    expect(approvalDetail(edit, ROOT)).not.toContain('every');
    expect(approvalDetail({ ...edit, replace_all: true }, ROOT)).toContain('(every match in the file)\n- a\n+ b');
    expect(approvalDetail({ command: 'ls', env: { A: '1' } }, ROOT, 'Bash')).toBe(
      'ls\n\nIt also said:\nenv: {"A":"1"}',
    );
    // A field it knows, with a value of another kind.
    expect(approvalDetail({ command: 'ls', cwd: ['/x'], run_in_background: 'yes' }, ROOT, 'Bash')).toBe(
      'ls\n\nIt also said:\ncwd: ["/x"]\nrun_in_background: "yes"',
    );
  });
});
