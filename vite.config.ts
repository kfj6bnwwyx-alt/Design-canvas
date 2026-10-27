import { defineConfig } from 'vite';
import react from '@vitejs/plugin-react';
import { fileURLToPath } from 'node:url';

// The canvas shell UI. Served by the proxy under /__canvas/ so it shares an
// origin with the proxied app (no cross-origin iframe).
export default defineConfig({
  root: fileURLToPath(new URL('./src/shell', import.meta.url)),
  base: '/__canvas/',
  plugins: [react()],
  build: {
    outDir: fileURLToPath(new URL('./dist/shell', import.meta.url)),
    emptyOutDir: true,
  },
});
