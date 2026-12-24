import { fileURLToPath } from 'node:url';
import react from '@vitejs/plugin-react';
import { defineConfig } from 'vite';

// The canvas writes in this app's source (e2e/directSwap.spec.ts), so it is no other flow's: a write here reloads only
// its own screens.
export default defineConfig({
  plugins: [react()],
  cacheDir: fileURLToPath(new URL('../../node_modules/.vite-direct-swap', import.meta.url)),
  server: { strictPort: true },
});
