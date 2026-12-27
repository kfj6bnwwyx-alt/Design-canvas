import { describe, expect, it } from 'vitest';
import { run, startUntil } from './packRun.ts';

const where = { cwd: import.meta.dirname, env: process.env };

describe('a program that cannot be started', () => {
  it('is a rejection that names it, from startUntil', async () => {
    await expect(startUntil('no-such-program-here', [], where, /up/)).rejects.toThrow(
      /no-such-program-here.*couldn't be started.*ENOENT/s,
    );
  });

  it('is a rejection from run too', async () => {
    await expect(run('no-such-program-here', [], where)).rejects.toThrow(/ENOENT/);
  });
});
