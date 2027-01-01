// Builds the injected inspector (an IIFE served to the target page), the one
// that only reads (copied beside a published board as `inspector.js`), what
// records a picture's elements when publishing, and the proxy server. The shell UI is built separately by `vite build`.
import fs from 'node:fs/promises';
import { build as esbuild } from 'esbuild';
import { writeRecord } from './bundled.mjs';
import { viewerShare, writeNotices } from './notices.mjs';

// What goes into each file built here, for `npm run audit:shipped` (scripts/bundled.mjs).
const outputs = {};
async function build(options) {
  const { metafile } = await esbuild({ ...options, metafile: true });
  Object.assign(outputs, metafile.outputs);
}

const EARLY = 'src/inspector/early.ts';
const inspectors = [
  ['src/inspector/index.ts', 'dist/inspector.js'],
  // Run before the page's own scripts, to hold its animation frames (server/inject.ts).
  [EARLY, 'dist/inspector-early.js'],
  ['src/inspector/view.ts', 'dist/inspector-view.js'],
  // What a page holds, read in the browser that takes a published board's pictures. It's run with `eval`, and
  // server/screenshot.ts calls its exports by this name.
  ['src/inspector/capture.ts', 'dist/inspector-capture.js', '__canvasCapture'],
];
for (const [entry, outfile, globalName] of inspectors) {
  await build({
    entryPoints: [entry],
    outfile,
    bundle: true,
    format: 'iife',
    target: 'es2020',
    minify: true,
    ...(globalName && { globalName }),
    // The inspector's timers are the browser's own, which the frame hold doesn't hear as the page's.
    ...(entry !== EARLY && { inject: ['src/inspector/ownTimers.ts'] }),
  });
}

await build({
  entryPoints: ['server/cli.ts'],
  outfile: 'dist/server/cli.js',
  bundle: true,
  platform: 'node',
  format: 'esm',
  target: 'node22',
  // Vite and esbuild are only loaded in --dev mode, playwright-core for screenshots.
  external: ['vite', 'esbuild', 'playwright-core'],
});

// The plugin a project adds to its own Vite for its elements to say where they are written (SPEC.md section 4), and its
// types by hand: a project's Vite may be another copy than this one, whose types wouldn't be the same to TypeScript.
await build({
  entryPoints: ['adapters/vite.ts'],
  outfile: 'dist/vite.js',
  bundle: true,
  platform: 'node',
  format: 'esm',
  target: 'node22',
});
await fs.copyFile('adapters/public.d.ts', 'dist/vite.d.ts');
// Its part in the page, which it reads from beside itself and serves as it is written.
await fs.mkdir('dist/inPage', { recursive: true });
await fs.copyFile('adapters/inPage/react.js', 'dist/inPage/react.js');
await writeRecord('scripts', outputs);
// Last, once every build of `npm run build` has recorded what it took in.
await writeNotices('dist/THIRD-PARTY-NOTICES.txt');
// In the viewer's folder, so `canvas publish` copies it beside a board with the code it is about.
await writeNotices('dist/viewer/THIRD-PARTY-NOTICES.txt', viewerShare);
