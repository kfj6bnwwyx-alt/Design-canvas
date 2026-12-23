// `canvas publish --without-hidden`: the notes and documents marked *Hide from AI* are kept from Claude, and a
// published board is public, so this leaves them out of it, with the lines attached to them. A document is hidden if any
// card for it is, as Claude's own tools judge it (src/shell/boardNotes.ts): every card for it goes.

import { plural } from '../../src/shared/text.ts';
import type { Board, ConnectorEnd } from '../../src/shell/board.ts';
import { isAttached } from '../../src/shell/connectors.ts';
import { isHiddenThread } from '../comments/forClaude.ts';
import type { ProjectBoard } from './read.ts';

/** What was left out. */
export interface LeftOut {
  notes: number;
  docs: number;
  lines: number;
}

/** The board without what's hidden from Claude, and what that took out. */
export function withoutHiddenItems(board: Board): { board: Board; left: LeftOut } {
  const docs = board.docs ?? [];
  const hiddenSlugs = new Set(docs.filter((d) => d.hiddenFromAI).map((d) => d.slug));
  const hiddenNotes = board.notes.filter((n) => n.hiddenFromAI);
  const hiddenDocs = docs.filter((d) => hiddenSlugs.has(d.slug));
  const hidden = new Set([...hiddenNotes, ...hiddenDocs].map((i) => i.id));
  const touches = (e: ConnectorEnd) => isAttached(e) && hidden.has(e.item);
  const connectors = board.connectors.filter((c) => !touches(c.from) && !touches(c.to));
  return {
    board: {
      ...board,
      notes: board.notes.filter((n) => !n.hiddenFromAI),
      ...(board.docs && { docs: docs.filter((d) => !hiddenSlugs.has(d.slug)) }),
      connectors,
    },
    left: { notes: hiddenNotes.length, docs: hiddenSlugs.size, lines: board.connectors.length - connectors.length },
  };
}

/** The project's board with what's hidden from Claude taken out, and the documents' text with it. */
export function withoutHidden(project: ProjectBoard): { project: ProjectBoard; left: LeftOut } {
  const { board, left } = withoutHiddenItems(project.board);
  const kept = new Set((board.docs ?? []).map((d) => d.slug));
  const docs = new Map([...project.docs].filter(([slug]) => kept.has(slug)));
  // What was said about a hidden document goes with it.
  const gone = new Set((project.board.docs ?? []).filter((d) => !kept.has(d.slug)).map((d) => d.slug));
  const threads = project.threads.filter((t) => !isHiddenThread(t, gone));
  return { project: { ...project, board, docs, threads }, left };
}

/** One line for the summary. */
export function describeLeftOut(left: LeftOut): string {
  const parts = [
    left.notes && plural(left.notes, 'note'),
    left.docs && plural(left.docs, 'document'),
    left.lines && plural(left.lines, 'line'),
  ].filter(Boolean);
  return parts.length
    ? `Left out, as they're hidden from Claude: ${parts.join(', ')}.`
    : 'Nothing on the board is hidden from Claude, so nothing was left out.';
}
