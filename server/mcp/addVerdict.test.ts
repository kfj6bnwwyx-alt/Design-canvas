import { describe, expect, it } from 'vitest';
import { type AddReport, addVerdict, record } from './addVerdict.ts';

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
