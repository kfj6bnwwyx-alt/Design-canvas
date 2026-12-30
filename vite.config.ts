import { fileURLToPath } from 'node:url';
import react from '@vitejs/plugin-react';
import { defineConfig } from 'vite';
import { viteBundled } from './scripts/bundled.mjs';
import { workerEntities } from './scripts/workerEntities.ts';

// The canvas shell UI. Served by the proxy under /__canvas/ so it shares an
// origin with the proxied app (no cross-origin iframe).
const bundled = viteBundled('shell');

export default defineConfig({
  root: fileURLToPath(new URL('./src/shell', import.meta.url)),
  base: '/__canvas/',
  // Own dep cache: the React fixture also runs Vite from this node_modules.
  cacheDir: fileURLToPath(new URL('./node_modules/.vite-shell', import.meta.url)),
  plugins: [react(), bundled.plugin],
  worker: { plugins: () => [workerEntities(), bundled.worker()] },
  build: {
    outDir: fileURLToPath(new URL('./dist/shell', import.meta.url)),
    emptyOutDir: true,
  },
});
