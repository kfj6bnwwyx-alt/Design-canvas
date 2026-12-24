// A small setting of the project's in `.canvas/`, written by hand or by the board (private.json, routes.json): read
// afresh each time it's asked for, and followed, so the open boards go by it from the moment it's saved.

import fs from 'node:fs/promises';
import path from 'node:path';
import { watchFolder } from './folderWatch.ts';
import { canvasFile, readOwnFile } from './ownFile.ts';

/** Room for all one may hold, with some to spare. */
const MAX_FILE = 64 * 1024;

const isThere = (file: string): Promise<boolean> =>
  fs.lstat(file).then(
    () => true,
    () => false,
  );

/** The setting as it is on disk. A file that's there but can't be read, or is a link, is a problem, not "no setting". */
export async function readSettingFile<T>(
  root: string,
  name: string,
  parse: (text: string | null) => T,
  unreadable: () => T,
): Promise<T> {
  const file = canvasFile(root, name);
  try {
    const text = await readOwnFile(root, file, MAX_FILE);
    if (text === null && (await isThere(file))) return unreadable();
    return parse(text);
  } catch {
    return unreadable();
  }
}

/** Call `changed` when what `read` says changes. Returns a function that stops listening. */
export function watchSetting(
  root: string,
  read: () => Promise<unknown>,
  changed: () => void,
  wait?: number,
): () => void {
  let stopped = false;
  const says = () => read().then((s) => JSON.stringify(s));
  let last = says();
  const look = () => {
    last = last.then(async (before) => {
      const now = await says();
      if (!stopped && now !== before) changed();
      return now;
    });
  };
  const stop = watchFolder(path.dirname(canvasFile(root, 'any')), look, wait);
  return () => {
    stopped = true;
    stop();
  };
}
