// The project's `.canvas/private.json` (src/shared/privateSelectors.ts): read afresh each time it's asked for, since a
// person writes it by hand, and followed, so open screens leave out what it names from the moment it's saved.

import fs from 'node:fs/promises';
import path from 'node:path';
import {
  PRIVATE_FILE,
  type PrivateSetting,
  parsePrivateSetting,
  unreadableSetting,
} from '../src/shared/privateSelectors.ts';
import { watchFolder } from './folderWatch.ts';
import { canvasFile, readOwnFile } from './ownFile.ts';

/** Room for all it may hold, with some to spare. */
const MAX_FILE = 64 * 1024;

/** The setting as it is on disk. A file that's there but can't be read, or is a link, is a problem, not "no setting". */
export async function readPrivateSetting(root: string): Promise<PrivateSetting> {
  const file = canvasFile(root, PRIVATE_FILE);
  try {
    const text = await readOwnFile(root, file, MAX_FILE);
    if (text === null && (await isThere(file))) return unreadableSetting();
    return parsePrivateSetting(text);
  } catch {
    return unreadableSetting();
  }
}

const isThere = (file: string): Promise<boolean> =>
  fs.lstat(file).then(
    () => true,
    () => false,
  );

/** Call `changed` when what the setting says changes. Returns a function that stops listening. */
export function watchPrivateSetting(root: string, changed: () => void, wait?: number): () => void {
  let stopped = false;
  const says = () => readPrivateSetting(root).then((s) => JSON.stringify(s));
  let last = says();
  const look = () => {
    last = last.then(async (before) => {
      const now = await says();
      if (!stopped && now !== before) changed();
      return now;
    });
  };
  const stop = watchFolder(path.dirname(canvasFile(root, PRIVATE_FILE)), look, wait);
  return () => {
    stopped = true;
    stop();
  };
}
