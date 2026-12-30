/** What `npm pack` must carry for an installed canvas to work with no build, and what must stay out of it. */

/** One of each thing the running canvas, a publish and npm read from the package. */
export const REQUIRED = [
  'package.json',
  'LICENSE',
  'README.md',
  'bin/canvas.js',
  'dist/server/cli.js',
  'dist/inspector.js',
  'dist/inspector-early.js',
  'dist/inspector-view.js',
  'dist/inspector-capture.js',
  'dist/shell/index.html',
  'dist/viewer/index.html',
  'dist/THIRD-PARTY-NOTICES.txt',
];

/** Folders whose files are named by their content, so only that there is one can be asked. */
const BUNDLES = ['dist/shell/assets/', 'dist/viewer/assets/'];

const AT_THE_TOP = new Set(['package.json', 'LICENSE', 'README.md']);

/** Built files and the command, and nothing of a project's own (`.canvas/`, `.env`). */
const belongs = (file: string) =>
  AT_THE_TOP.has(file) || (/^(bin|dist)\//.test(file) && !file.split('/').some((part) => part.startsWith('.')));

/** What's wrong with a package holding these files, empty when nothing is. */
export function packProblems(files: string[]): string[] {
  const held = new Set(files);
  const missing = [
    ...REQUIRED.filter((file) => !held.has(file)),
    ...BUNDLES.filter((dir) => !files.some((f) => f.startsWith(dir) && f.endsWith('.js'))).map((dir) => `${dir}*.js`),
  ];
  return [
    ...missing.map((file) => `missing: ${file}`),
    ...files.filter((file) => !belongs(file)).map((file) => `should not be there: ${file}`),
  ];
}
