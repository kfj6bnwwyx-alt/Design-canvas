// A published board writes a page's address without the values in its query (server/publish/private.ts), so a comment
// left there names the page that way. The saved board has the whole address, which is the one the comment is about.

import type { FrameModel } from '../../src/model/board.ts';
import { parseBoard } from '../../src/model/boardParse.ts';
import type { Thread } from '../../src/shared/comment.ts';
import { samePage } from '../../src/shared/paths.ts';
import { publicPage, withoutSecretQuery } from '../../src/shared/privacy.ts';
import { canvasFile, readOwnFile } from '../ownFile.ts';

/** A screen of the saved board, and the page it shows. */
export type SavedScreen = Pick<FrameModel, 'id' | 'path'>;

/** The saved board's screens; none when there's no board that can be read. */
export async function savedScreens(project: string): Promise<SavedScreen[]> {
  try {
    const text = await readOwnFile(project, canvasFile(project, 'board.json'));
    return (text === null ? null : parseBoard(JSON.parse(text)))?.frames ?? [];
  } catch {
    return [];
  }
}

/** Whether a page as a published board names it may be this one. */
const isPublicly = (path: string, page: string): boolean =>
  [path, publicPage(path), withoutSecretQuery(path)].some((p) => samePage(p, page));

/**
 * The thread on the saved board's own page: that of the screen it was left on (`screen`, its id), while that still
 * shows the page. An issue from before the id was kept is put on the first screen its page may be.
 */
export function onSavedPage(thread: Thread, screens: readonly SavedScreen[], screen?: string): Thread {
  const { anchor } = thread;
  if (!('page' in anchor)) return thread;
  const may = screens.filter((s) => isPublicly(s.path, anchor.page));
  const on = may.find((s) => s.id === screen) ?? may.find((s) => samePage(s.path, anchor.page)) ?? may[0];
  return on && !samePage(on.path, anchor.page) ? { ...thread, anchor: { ...anchor, page: on.path } } : thread;
}
