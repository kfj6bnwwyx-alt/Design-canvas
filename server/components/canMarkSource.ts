// Whether the source mapping plugin (`visual-canvas/vite`) can be used in a project, so that it is only advised where it
// can: it marks JSX, in Vite's own dev server.

import path from 'node:path';
import { asRecord, readJson } from '../detect/files.ts';
import { loadsEachModule } from '../detect/unbundled.ts';

const JSX = ['react', 'preact', 'solid-js'];

export async function canMarkSource(root: string): Promise<boolean> {
  const pkg = await readJson(path.join(root, 'package.json'));
  const deps = { ...asRecord(pkg?.dependencies), ...asRecord(pkg?.devDependencies) };
  return JSX.some((name) => name in deps) && (await loadsEachModule(root));
}
