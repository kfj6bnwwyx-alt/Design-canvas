// Where a draft's file goes when it is no longer wanted: `.canvas/drafts/.removed/`, never deleted and never
// replacing what's already there, so it can be moved back. Used by the tidy-up at start (`draftTidy.ts`) and before a
// draft is drawn again over a removed screen's file (`drafts.ts`).

import path from 'node:path';
import { makeOwnFolder, renameOwnFile } from './ownFile.ts';

const REMOVED = '.removed';

/** Move one draft aside under a name not yet taken there, and return its project-relative path; throws when there's none. */
export async function moveDraftAside(root: string, file: string, slug: string): Promise<string> {
  const dir = path.join(path.dirname(file), REMOVED);
  await makeOwnFolder(root, dir);
  for (let n = 1; n < 100; n++) {
    const to = path.join(dir, n === 1 ? `${slug}.html` : `${slug}-${n}.html`);
    try {
      await renameOwnFile(root, file, to);
      return path.relative(root, to).split(path.sep).join('/');
    } catch (err) {
      if ((err as NodeJS.ErrnoException).code !== 'EEXIST') throw err;
    }
  }
  throw new Error(`Every name for ${slug} in ${REMOVED} is taken.`);
}
