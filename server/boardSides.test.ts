import { execFileSync } from 'node:child_process';
import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';
import { afterEach, beforeEach, describe, expect, it } from 'vitest';
import { defaultBoard } from '../src/shell/board.ts';
import { BOARD_VERSION } from '../src/shell/boardParse.ts';
import { boardSides, conflictSides, mergedFromMarkers } from './boardSides.ts';

let repo: string;
beforeEach(() => {
  repo = fs.mkdtempSync(path.join(os.tmpdir(), 'canvas-sides-'));
});
afterEach(() => fs.rmSync(repo, { recursive: true, force: true }));

const git = (...args: string[]) =>
  execFileSync(
    'git',
    ['-c', 'user.name=t', '-c', 'user.email=t@example.com', '-c', 'init.defaultBranch=main', ...args],
    {
      cwd: repo,
      encoding: 'utf8',
      stdio: ['ignore', 'pipe', 'pipe'],
      env: { ...process.env, GIT_CONFIG_GLOBAL: '/dev/null', GIT_CONFIG_SYSTEM: '/dev/null' },
    },
  );

const board = (frames: { id: string; x: number }[], notes: { id: string }[] = []) => ({
  version: BOARD_VERSION,
  frames: frames.map((f) => ({ ...defaultBoard('http://localhost:3000').frames[0], y: 0, ...f })),
  notes: notes.map((n) => ({ ...n, x: 0, y: 0, runs: [] })),
  connectors: [],
});
const file = (b: object) => `${JSON.stringify(b, null, 2)}\n`;

/** A real `git merge` of two branches that both moved screen `a`, one adding a note and the other a screen. */
function conflictedFile(style: 'merge' | 'diff3' | 'zdiff3'): string {
  const target = path.join(repo, 'board.json');
  git('init');
  git('config', 'merge.conflictStyle', style);
  fs.writeFileSync(target, file(board([{ id: 'a', x: 0 }])));
  git('add', '.');
  git('commit', '-m', 'start');
  git('checkout', '-b', 'theirs');
  fs.writeFileSync(
    target,
    file(
      board([
        { id: 'a', x: 300 },
        { id: 'b', x: 900 },
      ]),
    ),
  );
  git('commit', '-am', 'theirs');
  git('checkout', 'main');
  fs.writeFileSync(target, file(board([{ id: 'a', x: 100 }], [{ id: 'n1' }])));
  git('commit', '-am', 'ours');
  expect(() => git('merge', 'theirs')).toThrow();
  return fs.readFileSync(target, 'utf8');
}

describe('conflictSides', () => {
  it('reads both sides out of a real merge, the common text on both', () => {
    const text = conflictedFile('merge');
    expect(text).toContain('<<<<<<<');
    const sides = conflictSides(text);
    expect(sides?.base).toBeNull();
    const ours = JSON.parse(sides?.ours ?? '');
    const theirs = JSON.parse(sides?.theirs ?? '');
    expect(ours.frames.map((f: { id: string; x: number }) => [f.id, f.x])).toEqual([['a', 100]]);
    expect(theirs.frames.map((f: { id: string; x: number }) => [f.id, f.x])).toEqual([
      ['a', 300],
      ['b', 900],
    ]);
  });

  it.each(['diff3', 'zdiff3'] as const)('reads the board they started from too, in %s style', (style) => {
    const text = conflictedFile(style);
    expect(text).toContain('|||||||');
    const sides = conflictSides(text);
    const base = JSON.parse(sides?.base ?? '');
    expect(base.frames.map((f: { id: string; x: number }) => [f.id, f.x])).toEqual([['a', 0]]);
    expect(JSON.parse(sides?.ours ?? '').frames[0].x).toBe(100);
  });

  it('is null for a file with no markers, or markers that are not in git order', () => {
    expect(conflictSides('{"version":2}\n')).toBeNull();
    expect(conflictSides('<<<<<<< HEAD\n{"a":1}\n')).toBeNull();
    expect(conflictSides('=======\n>>>>>>> x\n')).toBeNull();
    expect(conflictSides('<<<<<<< HEAD\n<<<<<<< again\n=======\n>>>>>>> x\n')).toBeNull();
  });
});

describe('boardSides and mergedFromMarkers', () => {
  it('needs both sides to be boards', () => {
    expect(boardSides('<<<<<<< HEAD\n{"version":2}\n=======\nnot json\n>>>>>>> t\n')).toBeNull();
    expect(boardSides('<<<<<<< HEAD\n{"version":2}\n=======\n{"version":99}\n>>>>>>> t\n')).toBeNull();
  });

  it('merges from the base git wrote: what each side added is kept, and ours wins the clash', () => {
    const merged = mergedFromMarkers(conflictedFile('diff3'), null) as ReturnType<typeof board>;
    expect(merged.version).toBe(BOARD_VERSION);
    expect(merged.frames.map((f) => [f.id, f.x])).toEqual([
      ['a', 100],
      ['b', 900],
    ]);
    expect(merged.notes.map((n) => n.id)).toEqual(['n1']);
  });

  it('without a base in the file, starts from the last board the canvas had', () => {
    // The last board had screen a at 0: a screen only the other side lacks is then removed by it, not added by ours.
    const last = board([
      { id: 'a', x: 0 },
      { id: 'gone', x: 5 },
    ]);
    const merged = mergedFromMarkers(conflictedFile('merge'), last) as ReturnType<typeof board>;
    expect(merged.frames.map((f) => f.id)).toEqual(['a', 'b']);
  });

  it('without either, starts from nothing: everything on both sides is added', () => {
    const merged = mergedFromMarkers(conflictedFile('merge'), null) as ReturnType<typeof board>;
    expect(merged.frames.map((f) => [f.id, f.x])).toEqual([
      ['a', 100],
      ['b', 900],
    ]);
  });
});
