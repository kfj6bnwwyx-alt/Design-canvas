import fs from 'node:fs/promises';
import { build } from 'esbuild';

/** Some tests fetch the inspector (and the early script) the canvas serves, which a fresh clone hasn't built. It's quick, so they don't need all of it. */
export default async function ensureInspector() {
  for (const [entry, outfile] of [
    ['src/inspector/index.ts', 'dist/inspector.js'],
    ['src/inspector/early.ts', 'dist/inspector-early.js'],
  ]) {
    const built = await fs.stat(outfile).catch(() => null);
    // The inspector's timers are the browser's own, which the frame hold doesn't hear as the page's.
    const inject = entry.endsWith('index.ts') ? ['src/inspector/ownTimers.ts'] : [];
    if (!built) await build({ entryPoints: [entry], outfile, bundle: true, format: 'iife', inject });
  }
}
