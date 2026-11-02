// Builds the injected inspector (an IIFE served to the target page) and the
// proxy server. The shell UI is built separately by `vite build`.
import { build } from 'esbuild';

await build({
  entryPoints: ['src/inspector/index.ts'],
  outfile: 'dist/inspector.js',
  bundle: true,
  format: 'iife',
  target: 'es2020',
  minify: true,
});

await build({
  entryPoints: ['server/cli.ts'],
  outfile: 'dist/server/cli.js',
  bundle: true,
  platform: 'node',
  format: 'esm',
  target: 'node20',
  // Vite and esbuild are only loaded in --dev mode, playwright-core for screenshots.
  external: ['vite', 'esbuild', 'playwright-core'],
});
