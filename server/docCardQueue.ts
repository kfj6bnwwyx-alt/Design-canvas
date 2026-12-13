import path from 'node:path';
import { type DocPlacement, parsePlaceDocs } from '../src/shared/docPlacement.ts';
import { canvasFile, keepLocalFilesOutOfGit, readOwnFile, writeOwnFile } from './ownFile.ts';
import { warnIfFailed } from './warn.ts';

/** Where the cards still to be placed are kept: one person's, so it stays out of git (`LOCAL_FILES`). */
export const DOC_QUEUE_FILE = 'doc-cards.json';

/** The queue of cards waiting to be placed, kept in memory only when there's no project folder to keep it in. */
export interface DocCardQueue {
  read: () => Promise<DocPlacement[]>;
  write: (docs: DocPlacement[]) => void;
  /** Resolves once every write so far has been made. */
  flush: () => Promise<void>;
}

export const memoryQueue: DocCardQueue = { read: async () => [], write: () => {}, flush: async () => {} };

/** The queue as a file in the project's `.canvas/`, written one change after another so the last always wins. */
export function fileQueue(root: string): DocCardQueue {
  const file = canvasFile(root, DOC_QUEUE_FILE);
  let writing: Promise<void> = Promise.resolve();
  return {
    async read() {
      const text = await readOwnFile(root, file).catch(() => null);
      if (!text) return [];
      try {
        return parsePlaceDocs(JSON.parse(text));
      } catch {
        return [];
      }
    },
    flush: () => writing,
    write(docs) {
      const text = `${JSON.stringify({ docs }, null, 2)}\n`;
      writing = writing
        .then(async () => {
          await keepLocalFilesOutOfGit(root);
          await writeOwnFile(root, file, text);
        })
        .catch(warnIfFailed(`couldn't keep ${path.basename(file)}`));
    },
  };
}
