// Builds Canvas.app into out/. The app runs the canvas of this repository, so where that is goes in with it.
import fs from 'node:fs/promises';
import path from 'node:path';
import { fileURLToPath } from 'node:url';
import { packager } from '@electron/packager';

const here = path.dirname(fileURLToPath(import.meta.url));
const BUILT = path.join(here, 'built.json');
/** What the app is made of; everything else in this folder stays out of it. */
const IN_THE_APP = ['/package.json', '/main.js', '/preload.cjs', '/canvasProcess.js', '/built.json', '/ui', '/icons'];

const inTheApp = (file) => file === '' || IN_THE_APP.some((kept) => file === kept || file.startsWith(`${kept}/`));

await fs.writeFile(BUILT, JSON.stringify({ canvasBin: path.resolve(here, '../bin/canvas.js') }));
try {
  const [out] = await packager({
    dir: here,
    out: path.join(here, 'out'),
    name: 'Canvas',
    appBundleId: 'dev.designcanvas.desktop',
    icon: path.join(here, 'icons/icon.icns'),
    overwrite: true,
    prune: true,
    ignore: (file) => !inTheApp(file),
    quiet: true,
  });
  console.log(path.join(out, 'Canvas.app'));
} finally {
  await fs.rm(BUILT, { force: true });
}
