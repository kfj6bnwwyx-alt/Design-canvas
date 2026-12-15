import { execFileSync } from 'node:child_process';
import { Worker } from 'node:worker_threads';
import { describe, expect, it } from 'vitest';
import { cpuNow, cpuTime } from './cpuTime.ts';

describe('cpuTime', () => {
  it('counts work done', () => {
    // Spins until this thread has had 50 ms of CPU, not 50 ms by the clock, which a busy machine may give it a fraction of.
    const start = cpuNow();
    expect(
      cpuTime(() => {
        while (cpuNow() - start < 50);
      }),
    ).toBeGreaterThan(30);
  });

  it.runIf(typeof process.threadCpuUsage === 'function')(
    'leaves out work on the process’s other threads',
    async () => {
      // A worker spins for 300 ms of CPU while this thread waits for it, as the garbage collector's helpers work alongside.
      const flag = new Int32Array(new SharedArrayBuffer(4));
      const worker = new Worker(
        `const { workerData: flag } = require('node:worker_threads');
       const t = process.cpuUsage(); while (process.cpuUsage(t).user < 300_000);
       Atomics.store(flag, 0, 1); Atomics.notify(flag, 0);`,
        { eval: true, workerData: flag },
      );
      const ms = cpuTime(() => {
        Atomics.wait(flag, 0, 0, 30_000);
      });
      await worker.terminate();
      expect(Atomics.load(flag, 0)).toBe(1);
      expect(ms).toBeLessThan(150);
      // The worker's 300 ms of CPU takes as long on the clock as the machine lets it have; the wait above gives up at 30 s.
    },
    40_000,
  );

  it('leaves out time spent waiting, as on a machine busy with other work', () => {
    // Another process works for half a second while this one waits for it.
    const ms = cpuTime(() => {
      execFileSync(process.execPath, ['-e', 'const t = Date.now() + 500; while (Date.now() < t);']);
    });
    expect(ms).toBeLessThan(250);
  });
});
