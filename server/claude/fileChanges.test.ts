import { describe, expect, it } from 'vitest';
import { changesDone } from './changeShown.ts';
import { asInput, changesOf, type FileChange, filesOf, plainFile } from './fileChanges.ts';

const move: FileChange = { kind: 'move', path: 'a.ts', to: 'b.ts' };

describe('filesOf', () => {
  it('is the file a tool changes, and nothing for one that changes none or any', () => {
    expect(filesOf('Edit', { file_path: 'a.ts' })).toEqual(['a.ts']);
    expect(filesOf('NotebookEdit', { notebook_path: 'a.ipynb' })).toEqual(['a.ipynb']);
    expect(filesOf('Bash', { command: 'ls', file_path: 'a.ts' })).toEqual([]);
    expect(filesOf('constructor', { file_path: 'a.ts' })).toEqual([]);
    expect(filesOf('Edit', {})).toEqual([]);
  });

  it('is both ends of a move, and every file of several', () => {
    expect(filesOf('Edit', { changes: [move, { kind: 'delete', path: 'c.ts' }] })).toEqual(['a.ts', 'b.ts', 'c.ts']);
  });
});

describe('changesOf', () => {
  it('counts a file named apart from the list, and what it can’t read', () => {
    const changes = [{ kind: 'edit', path: 'a.ts' }, { kind: 'chmod', path: 'b.ts' }, 'c.ts'];
    expect(changesOf('Edit', { file_path: 'x.ts', changes }).map((c) => [c.kind, c.path])).toEqual([
      ['edit', 'x.ts'],
      ['edit', 'a.ts'],
      ['other', 'b.ts'],
      ['other', null],
    ]);
  });

  it('is of the tools that change files alone: another’s `changes` are its own', () => {
    expect(changesOf('mcp__x__y', { changes: [move] })).toEqual([]);
  });
});

describe('plainFile', () => {
  it('is the file of one edit, or one new file', () => {
    for (const tool of ['Write', 'Edit', 'MultiEdit']) expect(plainFile(tool, { file_path: 'a.ts' })).toBe('a.ts');
    expect(plainFile('Edit', { changes: [{ kind: 'create', path: 'a.ts' }] })).toBe('a.ts');
  });

  it('is none for anything else', () => {
    const edit = { kind: 'edit', path: 'a.ts' };
    for (const changes of [[], [move], [{ kind: 'delete', path: 'a.ts' }], [edit, edit], [{ kind: 'edit', path: '' }]])
      expect(plainFile('Edit', { changes }), JSON.stringify(changes)).toBeNull();
    expect(plainFile('Edit', { file_path: 'a.ts', changes: [edit] })).toBeNull();
    expect(plainFile('Edit', { file_path: 'a.ts', move_path: 'b.ts' })).toBeNull();
    expect(plainFile('Edit', { file_path: 'a.ts', command: 'mv a.ts b.ts' })).toBeNull();
    expect(plainFile('NotebookEdit', { notebook_path: 'a.ipynb' })).toBeNull();
    expect(plainFile('Bash', { command: 'ls', changes: [edit] })).toBeNull();
  });
});

describe('asInput', () => {
  it('writes one plain edit as Claude’s own tool would have it, and lists the rest', () => {
    expect(asInput([{ kind: 'edit', path: 'a.ts', content: 'x' }])).toEqual({ file_path: 'a.ts', content: 'x' });
    expect(asInput([move])).toEqual({ changes: [move] });
    expect(asInput([{ kind: 'edit', path: null }])).toEqual({ changes: [{ kind: 'edit', path: null }] });
  });
});

describe('changesDone', () => {
  it('says what happened to each file, by its last two parts', () => {
    const draft = '/p/.canvas/drafts/x.html';
    expect(changesDone([{ kind: 'edit', path: draft }])).toBe('Changed drafts/x.html');
    expect(changesDone([{ kind: 'move', path: draft, to: '/p/vite.config.ts' }])).toBe(
      'Moved drafts/x.html → p/vite.config.ts',
    );
    expect(changesDone([{ kind: 'move', path: draft, to: null }])).toContain('somewhere it did not name');
    expect(changesDone([{ kind: 'delete', path: draft }])).toBe('Deleted drafts/x.html');
    expect(changesDone([{ kind: 'create', path: draft }])).toBe('Created drafts/x.html');
    expect(changesDone([{ kind: 'edit', path: draft }, move, { kind: 'delete', path: 'c.ts' }])).toBe(
      'Changed 3 files: drafts/x.html, a.ts → b.ts, c.ts (deleted)',
    );
  });
});
