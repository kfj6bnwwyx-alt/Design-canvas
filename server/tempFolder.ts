import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';

// A project in the system's temporary folder is cleared by the system, and the board, comments and edits in its
// `.canvas/` go with it.

/** The folders a system clears, besides the one `os.tmpdir()` names: the usual ones on macOS and Linux. */
const CLEARED = ['/tmp', '/private/tmp', '/var/folders', '/private/var/folders', '/var/tmp', '/private/var/tmp'];

/** A folder as the file system has it, links followed as far as it exists, and the rest as written. */
function resolved(dir: string): string {
  const full = path.resolve(dir);
  try {
    return fs.realpathSync(full);
  } catch {
    const up = path.dirname(full);
    return up === full ? full : path.join(resolved(up), path.basename(full));
  }
}

/** Whether `child` is `parent` or inside it. */
const within = (parent: string, child: string): boolean => {
  const rel = path.relative(parent, child);
  return rel === '' || (!rel.startsWith('..') && !path.isAbsolute(rel));
};

/**
 * Whether the project is under `/tmp`, which Codex's sandbox keeps readable. The other temporary folders, `$TMPDIR`
 * among them, are not: a secret there is kept like anywhere else (server/agents/codex/contract.test.ts).
 */
export function isUnderTmp(root: string): boolean {
  const at = resolved(root);
  return ['/tmp', '/private/tmp'].some((dir) => within(resolved(dir), at));
}

/** Added to `tempFolderNote` for a project under `/tmp` while Codex is the agent. */
export const codexTmpNote =
  "It's under /tmp, which Codex's sandbox keeps readable, so a run of Codex from the board can read secret files here, such as .env.";

/** Whether the project folder is inside one the system clears, by where each of them really is. */
export function isInTempFolder(root: string, tmp: string = os.tmpdir()): boolean {
  const at = resolved(root);
  return [tmp, ...CLEARED].some((dir) => within(resolved(dir), at));
}

/** What to tell the person, in the terminal and on the board. */
export const tempFolderNote =
  "This project is in the system's temporary folder, which the system may clear, taking the board, comments and edits in .canvas/ with it. Keep the project somewhere else, or copy .canvas/ out before you stop.";
