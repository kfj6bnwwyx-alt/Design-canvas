import { fileURLToPath } from 'node:url';
import react from '@vitejs/plugin-react';
import { defineConfig } from 'vite';
// What a project imports as `visual-canvas/vite`.
import { canvasSource } from '../../adapters/vite.ts';

export default defineConfig({
  plugins: [canvasSource(), react()],
  cacheDir: fileURLToPath(new URL('../../node_modules/.vite-components', import.meta.url)),
  server: { strictPort: true },
});
