import { describe, expect, it } from 'vitest';
import { type AddReport, addedScreen, addVerdict, movedNote, record } from './addVerdict.ts';

describe('addVerdict', () => {
  it('reads a string as a refusal', () => {
    expect(addVerdict('No such page')).toEqual({ kind: 'refused', why: 'No such page' });
  });

  it('reads a screen the board already had as skipped', () => {
    expect(addVerdict({ existed: true })).toEqual({ kind: 'skipped' });
  });

  it('counts anything else, even no answer from the canvas, as added', () => {
    expect(addVerdict({})).toEqual({ kind: 'added' });
    expect(addVerdict(null)).toEqual({ kind: 'added' });
  });
});

describe('a screen whose page sent it elsewhere', () => {
  const moved = { page: '/orders', sharedWith: ['Laptop'] };

  it('carries where it went in the verdict', () => {
    expect(addVerdict({ movedTo: moved })).toEqual({ kind: 'added', movedTo: moved });
  });

  it('says where it ended, who else is there, and that remove_screen takes one by name', () => {
    expect(addedScreen('/old', 'Laptop', moved)).toMatchObject({
      page: '/old',
      endedAt: '/orders',
      alsoShownBy: ['Laptop'],
    });
    const note = movedNote('/old', moved);
    expect(note).toContain('sent /old to /orders');
    expect(note).toContain('"Laptop" already showed /orders at this size');
    expect(note).toContain('remove_screen takes one of them by its name');
  });

  it('says only where it went when nothing else is there, and nothing at all for a screen that stayed', () => {
    const alone = addedScreen('/old', 'Laptop', { page: '/orders', sharedWith: [] });
    expect(alone.alsoShownBy).toBeUndefined();
    expect(alone.note).not.toContain('remove_screen');
    expect(addedScreen('/a', 'Laptop')).toEqual({ page: '/a', device: 'Laptop' });
  });

  it('is told in the report with the added screen', () => {
    const report: AddReport = { added: [], skipped: [], refused: [] };
    record(report, '/old', 'Laptop', { kind: 'added', movedTo: moved });
    expect(report.added[0]).toMatchObject({ page: '/old', device: 'Laptop', endedAt: '/orders' });
  });
});

describe('record', () => {
  it('sorts each screen into its list', () => {
    const report: AddReport = { added: [], skipped: [], refused: [] };
    record(report, '/a', 'Laptop', { kind: 'added' });
    record(report, '/b', 'Laptop', { kind: 'skipped' });
    record(report, '/c', 'Mobile', { kind: 'refused', why: 'nope' });
    expect(report.added).toEqual([{ page: '/a', device: 'Laptop' }]);
    expect(report.skipped).toMatchObject([{ page: '/b', device: 'Laptop' }]);
    expect(report.refused).toEqual([{ page: '/c', device: 'Mobile', why: 'nope' }]);
  });
});
