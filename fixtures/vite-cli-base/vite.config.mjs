import { fileURLToPath } from 'node:url';
import { defineConfig } from 'vite';

// An app whose base is given by its dev script (`vite --base /store/`) and not here (e2e/safeHmr.spec.ts).
export default defineConfig({
  cacheDir: fileURLToPath(new URL('../../node_modules/.vite-cli-base', import.meta.url)),
  server: { strictPort: true },
});
