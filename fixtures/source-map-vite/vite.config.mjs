import { fileURLToPath } from 'node:url';
import react from '@vitejs/plugin-react';
import { defineConfig } from 'vite';
// What a project imports as `visual-canvas/vite`.
import { canvasSource } from '../../adapters/vite.ts';

// The canvas writes in this app's source, so it is no other flow's: a write here reloads only its own screens.
export default defineConfig({
  plugins: [canvasSource(), react()],
  cacheDir: fileURLToPath(new URL('../../node_modules/.vite-source-map', import.meta.url)),
  server: { strictPort: true },
});
