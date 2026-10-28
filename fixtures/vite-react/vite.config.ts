import { fileURLToPath } from 'node:url';
import react from '@vitejs/plugin-react';
import { defineConfig } from 'vite';

// A sample target app for the canvas. Uses the repo's root node_modules, but
// its own dep cache so it never shares one with the canvas shell's Vite.
export default defineConfig({
  plugins: [react()],
  cacheDir:
    process.env.CANVAS_FIXTURE_CACHE ??
    fileURLToPath(new URL('../../node_modules/.vite-fixture-react', import.meta.url)),
  server: { port: 5173, strictPort: true },
});
