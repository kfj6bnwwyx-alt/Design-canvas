import os from 'node:os';
import path from 'node:path';

// A project folder gets no `.canvas/` unless `--project` names it, when it is a home folder or a filesystem root: a
// canvas started with no `--project` there would otherwise leave its board, comments and edits mixed into everything
// else in it.

/** Whether `root` is a home folder or a filesystem root: where nothing of a project belongs by default. */
export function isProtectedRoot(root: string, home: string = os.homedir()): boolean {
  const at = path.resolve(root);
  return at === path.resolve(home) || at === path.parse(at).root;
}

/** What to tell someone when it wasn't written. */
export const protectedRootNote = (root: string) =>
  `Nothing is saved: ${root} is a home or root folder, so the canvas won't put .canvas/ there. The board works for this session. Start it with --project <folder> to keep your work.`;
