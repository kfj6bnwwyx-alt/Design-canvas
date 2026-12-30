// A small project written to a temp folder, for the tests of what reads one.

import fs from 'node:fs/promises';
import os from 'node:os';
import path from 'node:path';

export async function writeProject(files: Record<string, string>, root?: string): Promise<string> {
  const at = root ?? (await fs.realpath(await fs.mkdtemp(path.join(os.tmpdir(), 'canvas-components-'))));
  for (const [rel, text] of Object.entries(files)) {
    await fs.mkdir(path.dirname(path.join(at, rel)), { recursive: true });
    await fs.writeFile(path.join(at, rel), text);
  }
  return at;
}

export const removeProject = (root: string): Promise<void> => fs.rm(root, { recursive: true, force: true });
