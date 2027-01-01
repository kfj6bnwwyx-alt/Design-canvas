import { describe, expect, it } from 'vitest';
import {
  commandInput,
  fileChangeInput,
  noteItem,
  readCodexNotification,
  turnFailure,
  unwrapCommand,
} from './events.ts';

const UPDATE = { type: 'update', move_path: null };

describe('a command’s request', () => {
  it('keeps the folder, the reason and the host with the command', () => {
    const networkApprovalContext = { host: 'example.com', protocol: 'https' };
    const said = {
      kind: 'command',
      command: `/bin/zsh -lc 'ls'`,
      cwd: '/x',
      reason: 'to look',
      networkApprovalContext,
    };
    expect(commandInput({ ...said, approvalId: null })).toEqual({
      command: 'ls',
      cwd: '/x',
      reason: 'to look',
      network: networkApprovalContext,
    });
    expect(commandInput({ command: 'ls' })).toEqual({ command: 'ls' });
    expect(commandInput({})).toEqual({ command: 'a command it did not name' });
  });

  it('says every field it does not know, under a name that can’t stand in for one the card goes by', () => {
    const more = { environmentId: 'cloud', grantEverything: true, kind: 'command', itemId: 'c', turnId: 't' };
    expect(commandInput({ command: 'ls', startedAtMs: 1, cwd: ['/x'], ...more })).toEqual({
      command: 'ls',
      'request.environmentId': 'cloud',
      'request.grantEverything': true,
      'request.cwd': ['/x'],
    });
    expect(commandInput({ command: 'ls', environmentId: null })).toEqual({ command: 'ls' });
    // As 0.179.0 sends every one: on this machine, with the answers it would take.
    const usual = { environmentId: 'local', availableDecisions: ['accept', 'cancel'] };
    expect(commandInput({ command: 'ls', ...usual })).toEqual({ command: 'ls' });
  });

  it.each([{ approvalId: 'again' }, { kind: 'writeStdin' }, { kind: 'humanCommand' }, { additionalPermissions: {} }])(
    'is refused where a yes would be for something its card can’t say: %j',
    (more) => {
      expect(commandInput({ command: 'npm test', ...more })).toBeNull();
    },
  );
});

describe('unwrapCommand', () => {
  it('takes off the shell a command runs under', () => {
    expect(unwrapCommand(`/bin/zsh -lc 'npm test'`)).toBe('npm test');
    expect(unwrapCommand(`bash -c 'echo '\\''hi'\\'''`)).toBe(`echo 'hi'`);
  });

  it('leaves anything else as it is', () => {
    expect(unwrapCommand('npm test')).toBe('npm test');
    expect(unwrapCommand(undefined)).toBe('');
  });
});

describe('readCodexNotification', () => {
  it('reads text, commands, file changes and canvas tools', () => {
    expect(readCodexNotification('item/agentMessage/delta', { delta: 'hi' })).toEqual([{ type: 'text', text: 'hi' }]);
    const started = (item: Record<string, unknown>) =>
      readCodexNotification('item/started', { item: { id: 'i', ...item } });
    expect(started({ type: 'commandExecution', command: 'ls' })).toEqual([
      { type: 'tool', id: 'i', name: 'Bash', input: { command: 'ls' } },
    ]);
    expect(started({ type: 'fileChange', changes: [{ path: 'a.ts', kind: UPDATE, diff: '+x' }] })).toEqual([
      { type: 'tool', id: 'i', name: 'Edit', input: { file_path: 'a.ts', content: '+x' } },
    ]);
    expect(started({ type: 'mcpToolCall', server: 'canvas', tool: 'set_status', arguments: { text: 'x' } })).toEqual([
      { type: 'tool', id: 'i', name: 'mcp__canvas__set_status', input: { text: 'x' } },
    ]);
    expect(started({ type: 'reasoning' })).toEqual([]);
  });

  it('says how a tool went, and counts a no as not having happened', () => {
    const done = (status: string, more = {}) =>
      readCodexNotification('item/completed', { item: { id: 'i', type: 'commandExecution', status, ...more } });
    expect(done('completed')).toEqual([{ type: 'tool-result', id: 'i', failed: false }]);
    expect(done('declined')).toEqual([{ type: 'tool-result', id: 'i', failed: true }]);
    expect(done('failed')).toEqual([{ type: 'tool-result', id: 'i', failed: true }]);
    expect(done('failed', { exitCode: 1 })).toEqual([{ type: 'tool-result', id: 'i', failed: true, exited: true }]);
  });

  it('ignores what it does not know', () => {
    expect(readCodexNotification('thread/started', { thread: {} })).toEqual([]);
    expect(readCodexNotification('item/started', { item: 'odd' })).toEqual([]);
  });
});

describe('fileChangeInput', () => {
  it('names the one file, so that a draft stays exempt and the person sees the change', () => {
    const item = { changes: [{ path: 'a.ts', kind: UPDATE, diff: '+x' }] };
    expect(fileChangeInput(item)).toEqual({ tool: 'Edit', input: { file_path: 'a.ts', content: '+x' } });
  });

  it('lists several, which no exemption covers', () => {
    const { input } = fileChangeInput({
      changes: [
        { path: '.canvas/drafts/a.html', kind: UPDATE, diff: '+1' },
        { path: 'b.ts', kind: { type: 'delete' }, diff: '2' },
      ],
    });
    expect(input).toEqual({
      changes: [
        { kind: 'edit', path: '.canvas/drafts/a.html', content: '+1' },
        { kind: 'delete', path: 'b.ts', content: '2' },
      ],
    });
  });

  it('still asks when it cannot see the change', () => {
    expect(fileChangeInput(undefined).input.file_path).toBeUndefined();
  });
});

describe('a file change that changed since it started', () => {
  it('is asked about, and told of, as it is now', () => {
    const items = new Map();
    const draft = { path: '.canvas/drafts/a.html', kind: UPDATE, diff: '+1' };
    noteItem(items, 'item/started', { item: { id: 'f', type: 'fileChange', changes: [draft] } });
    expect(fileChangeInput(items.get('f')).input).toEqual({ file_path: '.canvas/drafts/a.html', content: '+1' });
    const moved = { ...draft, kind: { type: 'update', move_path: 'vite.config.ts' } };
    const update = { itemId: 'f', changes: [moved] };
    noteItem(items, 'item/fileChange/patchUpdated', update);
    const { input } = fileChangeInput(items.get('f'));
    expect(input).toEqual({
      changes: [{ kind: 'move', path: '.canvas/drafts/a.html', to: 'vite.config.ts', content: '+1' }],
    });
    expect(readCodexNotification('item/fileChange/patchUpdated', update)).toEqual([
      { type: 'tool', id: 'f', name: 'Edit', input },
    ]);
  });
});

describe('turnFailure', () => {
  it('reads how a turn ended', () => {
    expect(turnFailure({ turn: { status: 'completed' } })).toBeNull();
    expect(turnFailure({ turn: { status: 'interrupted' } })).toBe('It was interrupted.');
    expect(turnFailure({ turn: { status: 'failed', error: { message: 'out of credits' } } })).toBe('out of credits');
    expect(turnFailure({})).toBe('Codex stopped with an error.');
  });
});
