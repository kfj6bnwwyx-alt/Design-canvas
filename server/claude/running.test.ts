import { describe, expect, it, vi } from 'vitest';
import { type Running, RunningRuns } from './running.ts';

const run = (id: string, token: string): Running => ({
  id,
  token,
  scope: 'whole',
  beside: false,
  at: 0,
  approvals: { request: vi.fn() },
  run: { stop: vi.fn(), kill: vi.fn() },
});

describe('RunningRuns', () => {
  it('tells two apart by the token each was given', () => {
    const runs = new RunningRuns();
    runs.add(run('r1', 't1'));
    runs.add(run('r2', 't2'));
    expect(runs.byToken('t2')?.id).toBe('r2');
    expect(runs.byToken('nope')).toBeUndefined();
    runs.delete('r2');
    expect(runs.byToken('t2')).toBeUndefined();
    expect(runs.size).toBe(1);
  });

  it('has an only one only while there is one', () => {
    const runs = new RunningRuns();
    expect(runs.only()).toBeUndefined();
    runs.add(run('r1', 't1'));
    expect(runs.only()?.id).toBe('r1');
    runs.add(run('r2', 't2'));
    expect(runs.only()).toBeUndefined();
  });

  it('ends all of them when the canvas goes', () => {
    const runs = new RunningRuns();
    const all = [run('r1', 't1'), run('r2', 't2')];
    for (const r of all) runs.add(r);
    runs.killAll();
    for (const r of all) expect(r.run.kill).toHaveBeenCalledOnce();
  });
});
