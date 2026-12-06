import { execFileSync } from 'node:child_process';
import { describe, expect, it } from 'vitest';
import { cpuTime } from './cpuTime.ts';

describe('cpuTime', () => {
  it('counts work done', () => {
    const until = performance.now() + 50;
    expect(
      cpuTime(() => {
        while (performance.now() < until);
      }),
    ).toBeGreaterThan(30);
  });

  it('leaves out time spent waiting, as on a machine busy with other work', () => {
    // Another process works for half a second while this one waits for it.
    const ms = cpuTime(() => {
      execFileSync(process.execPath, ['-e', 'const t = Date.now() + 500; while (Date.now() < t);']);
    });
    expect(ms).toBeLessThan(250);
  });
});
