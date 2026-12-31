import { fileURLToPath } from 'node:url';
import react from '@vitejs/plugin-react';
import { defineConfig } from 'vite';

export default defineConfig({
  plugins: [react()],
  cacheDir: fileURLToPath(new URL('../../node_modules/.vite-components-plain', import.meta.url)),
  server: { strictPort: true },
});
