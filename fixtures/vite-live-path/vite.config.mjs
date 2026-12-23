import { fileURLToPath } from 'node:url';
import { defineConfig } from 'vite';

// An app under a base of its own, whose hot updates have an address of their own: `/shop/live`
// (e2e/safeHmr.spec.ts). Vite tells each page of a change through a socket there.
export default defineConfig({
  base: '/shop/',
  cacheDir: fileURLToPath(new URL('../../node_modules/.vite-live-path', import.meta.url)),
  server: { strictPort: true, hmr: { path: 'live' } },
});
