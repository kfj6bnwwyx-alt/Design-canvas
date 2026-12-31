import { MAX_NOTES } from '../model/boardParse.ts';
import { FULL_NOTES } from '../model/duplicates.ts';
import { isError } from '../model/lineCommands.ts';
import { placedAt, wantedSpot } from '../model/noteCommands.ts';
import type { NoteView } from '../model/noteSpot.ts';
import { runsFromMarked } from '../model/notes.ts';
import { type AddNoteRequest, parseAddNote } from '../shared/noteCommands.ts';
import type { ShellOutcome } from '../shared/outcome.ts';
import { cardHeights } from './cardHeights.ts';
import { answerWith } from './proposals.ts';
import type { BoardApi } from './useBoard.ts';
import { useClaimedEvent } from './useClaimedEvent.ts';
import { useLatest } from './useLatest.ts';

interface Options {
  boards: Pick<BoardApi, 'addNoteNear' | 'board' | 'sizes' | 'updateNote'>;
  /** The middle of what the person is looking at, and the part of it in sight, for a note about no screen. */
  view: () => { center: { x: number; y: number }; view: NoteView | null };
  /** So that what Claude does is a step of its own to undo. */
  checkpoint: () => void;
}

/** Claude putting a note on the board over MCP. It lands where a person's new note would, and says what it is. */
export function useNoteCommands(options: Options): void {
  const latest = useLatest(options);

  const add = async (request: AddNoteRequest): Promise<ShellOutcome> => {
    const { boards, view, checkpoint } = latest.current;
    const { board } = boards;
    if (!board) return { error: 'The board is not ready yet.' };
    if (board.notes.length >= MAX_NOTES) return { error: `${FULL_NOTES}; remove some first.` };
    const { center, view: sight } = view();
    const spot = wantedSpot(board, boards.sizes, request.near, center, cardHeights.all(), request.point);
    if (isError(spot)) return spot;
    checkpoint();
    const note = boards.addNoteNear(spot.x, spot.y, request.near || request.point ? undefined : (sight ?? undefined));
    if (!note) return { error: 'The board is not ready yet.' };
    boards.updateNote(note.id, { runs: runsFromMarked(request.text) });
    const moved = request.point && placedAt(request.point, spot, note);
    return { id: note.id, ...(moved && { placedAt: moved }) };
  };

  useClaimedEvent('add-note', (data) => {
    const request = parseAddNote(data);
    if (request) answerWith(data, add(request));
  });
}
