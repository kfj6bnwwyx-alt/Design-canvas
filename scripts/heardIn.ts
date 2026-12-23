import fs from 'node:fs/promises';
import path from 'node:path';
import { expect, vi } from 'vitest';
import { watchFolder } from '../server/folderWatch.ts';

/**
 * Resolves once a watch on `dir` hears a change. Where the file system's events come from a stream that starts a moment
 * after `watch` returns (macOS), a write made right after it, 8 in 60 times, is never heard at all, however long it's
 * waited for; a watch made earlier is live once a later one has heard. It leaves a file named `probe` in `dir`.
 */
export async function heardIn(dir: string): Promise<void> {
  let heard = false;
  const stop = watchFolder(dir, () => (heard = true), 20);
  try {
    await vi.waitFor(
      async () => {
        await fs.writeFile(path.join(dir, 'probe'), String(Math.random()));
        expect(heard).toBe(true);
      },
      { timeout: 20_000, interval: 50 },
    );
  } finally {
    stop();
  }
}
