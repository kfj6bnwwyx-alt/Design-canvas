import path from 'node:path';
import { fileURLToPath } from 'node:url';
import { isFile } from './detect/files.ts';
import { canvasRoot } from './publish/built.ts';

/**
 * Whether the canvas runs from a clone, rather than from an installed package (`npm pack`, a release or `npx`), which
 * carries only what was built. What a person is told to run differs: an installed canvas has no folder to build in.
 */
export async function isClone(
  from: string = path.dirname(fileURLToPath(import.meta.url)),
  exists = isFile,
): Promise<boolean> {
  return exists(path.join(await canvasRoot(from, exists), 'tsconfig.json'));
}
