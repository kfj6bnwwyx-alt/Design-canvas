import { randomUUID } from 'node:crypto';
import fs from 'node:fs/promises';

/** What the file written beside another is called: that one's name, and an end no other file has. */
const TEMPORARY = /\.[\da-f]{8}(?:-[\da-f]{4}){3}-[\da-f]{12}\.tmp$/;

export const isTemporary = (name: string): boolean => TEMPORARY.test(name);

/**
 * Replace a file whole: written beside it and renamed over it, so a reader never sees half of it, and one that fails
 * leaves the old one as it was with nothing beside it. Renaming replaces a link at the name rather than write through
 * it. Who may read the old file may read the new one, and no one else, from the first.
 */
export async function writeWhole(file: string, text: string): Promise<void> {
  // A name no project can have ready, and `wx` won't write through a link that had it.
  const tmp = `${file}.${randomUUID()}.tmp`;
  let ours = true;
  const old = await fs.lstat(file).catch(() => null);
  const mode = old?.isFile() ? old.mode & 0o777 : null;
  try {
    await fs
      .writeFile(tmp, text, { flag: 'wx', ...(mode !== null && { mode }) })
      .catch((err: NodeJS.ErrnoException) => {
        // What has the name already isn't ours to take away.
        ours = err.code !== 'EEXIST';
        throw err;
      });
    // What the process masks out of a new file is put back.
    if (mode !== null) await fs.chmod(tmp, mode);
    await fs.rename(tmp, file);
  } catch (err) {
    // The reason it failed is what is told, whatever becomes of this.
    if (ours) await fs.rm(tmp, { force: true }).catch(() => {});
    throw err;
  }
}
