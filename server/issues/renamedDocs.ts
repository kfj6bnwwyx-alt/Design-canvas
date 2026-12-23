// A comment left on a published board names the document by the file's name as it was then. Its card keeps its id
// through a rename (the canvas's own, or one by hand the canvas followed), so the saved board says the name it has now.

import type { Thread } from '../../src/shared/comment.ts';
import { parseBoard } from '../../src/shell/boardParse.ts';
import { canvasFile, readOwnFile } from '../ownFile.ts';

/** Each card's document by the card's id; empty when there's no board that can be read. */
export async function savedDocCards(project: string): Promise<Map<string, string>> {
  try {
    const text = await readOwnFile(project, canvasFile(project, 'board.json'));
    const board = text === null ? null : parseBoard(JSON.parse(text));
    return new Map(board?.docs?.map((d) => [d.id, d.slug]));
  } catch {
    return new Map();
  }
}

/** The thread on the name its card's document has now; as it was where the card isn't on the board. */
export function onCurrentName(thread: Thread, card: string | undefined, cards: ReadonlyMap<string, string>): Thread {
  const slug = card ? cards.get(card) : undefined;
  if (!slug || thread.anchor.kind !== 'doc') return thread;
  return { ...thread, anchor: { kind: 'doc', slug } };
}
