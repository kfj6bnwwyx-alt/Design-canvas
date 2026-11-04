import fs from 'node:fs/promises';
import { build } from 'esbuild';

/** Some tests fetch the inspector the canvas serves, which a fresh clone hasn't built. It's quick, so they don't need all of it. */
export default async function ensureInspector() {
  const built = await fs.stat('dist/inspector.js').catch(() => null);
  if (built) return;
  await build({ entryPoints: ['src/inspector/index.ts'], outfile: 'dist/inspector.js', bundle: true, format: 'iife' });
}
