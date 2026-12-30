import { fileURLToPath } from 'node:url';
import react from '@vitejs/plugin-react';
import { defineConfig } from 'vite';
import { viteBundled } from './scripts/bundled.mjs';
import { workerEntities } from './scripts/workerEntities.ts';

// The published board's viewer (SPEC.md phase 8): a static page that `canvas publish` copies beside a board.json. It's
// served from wherever a host puts it, a sub-path included, so every address it uses is relative.
const bundled = viteBundled('viewer');

export default defineConfig({
  root: fileURLToPath(new URL('./src/viewer', import.meta.url)),
  base: './',
  // Own dep cache, apart from the shell's and the fixture's.
  cacheDir: fileURLToPath(new URL('./node_modules/.vite-viewer', import.meta.url)),
  plugins: [react(), bundled.plugin],
  worker: { plugins: () => [workerEntities(), bundled.worker()] },
  build: {
    outDir: fileURLToPath(new URL('./dist/viewer', import.meta.url)),
    emptyOutDir: true,
  },
});
