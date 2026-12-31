// A published board writes a page's address without the values in its query (server/publish/private.ts), so a comment
// left there names the page that way. The saved board has the whole address, which is the one the comment is about.

import { parseBoard } from '../../src/model/boardParse.ts';
import type { Thread } from '../../src/shared/comment.ts';
import { samePage } from '../../src/shared/paths.ts';
import { publicPage, withoutSecretQuery } from '../../src/shared/privacy.ts';
import { canvasFile, readOwnFile } from '../ownFile.ts';

/** The pages the saved board's screens show; none when there's no board that can be read. */
export async function savedPages(project: string): Promise<string[]> {
  try {
    const text = await readOwnFile(project, canvasFile(project, 'board.json'));
    return (text === null ? null : parseBoard(JSON.parse(text)))?.frames.map((f) => f.path) ?? [];
  } catch {
    return [];
  }
}

/**
 * The thread on the saved board's own page. Where two screens differ only in a value, the published board said nothing
 * of which it was, so it is the first; a page a screen shows as it is written stays.
 */
export function onSavedPage(thread: Thread, pages: readonly string[]): Thread {
  const { anchor } = thread;
  if (!('page' in anchor) || pages.some((p) => samePage(p, anchor.page))) return thread;
  const page = pages.find((p) => samePage(publicPage(p), anchor.page) || samePage(withoutSecretQuery(p), anchor.page));
  return page ? { ...thread, anchor: { ...anchor, page } } : thread;
}
