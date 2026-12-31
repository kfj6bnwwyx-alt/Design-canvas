import { MAX_HEADINGS } from '../model/boardParse.ts';
import { FULL_HEADINGS } from '../model/duplicates.ts';
import { wantedHeadingSpot } from '../model/headingCommands.ts';
import { isError } from '../model/lineCommands.ts';
import { placedAt } from '../model/noteCommands.ts';
import { type AddHeadingRequest, parseAddHeading } from '../shared/headingCommands.ts';
import type { ShellOutcome } from '../shared/outcome.ts';
import { cardHeights } from './cardHeights.ts';
import { answerWith } from './proposals.ts';
import type { BoardApi } from './useBoard.ts';
import { useClaimedEvent } from './useClaimedEvent.ts';
import { useLatest } from './useLatest.ts';

interface Options {
  boards: Pick<BoardApi, 'addHeadingNear' | 'board' | 'sizes'>;
  /** The middle of what the person is looking at, for a heading about no screen. */
  view: () => { center: { x: number; y: number } };
  /** So that what Claude does is a step of its own to undo. */
  checkpoint: () => void;
}

/** Claude putting a heading on the board over MCP. It lands where a person's would, and says what it is. */
export function useHeadingCommands(options: Options): void {
  const latest = useLatest(options);

  const add = async (request: AddHeadingRequest): Promise<ShellOutcome> => {
    const { boards, view, checkpoint } = latest.current;
    const { board } = boards;
    if (!board) return { error: 'The board is not ready yet.' };
    if ((board.headings?.length ?? 0) >= MAX_HEADINGS) return { error: `${FULL_HEADINGS}; remove some first.` };
    const words = { text: request.text, sub: request.sub, size: request.size ?? 'm' };
    const spot = wantedHeadingSpot(board, boards.sizes, request, words, view().center, cardHeights.all());
    if (isError(spot)) return spot;
    checkpoint();
    const heading = boards.addHeadingNear(spot.x, spot.y, { ...words, align: spot.align });
    if (!heading) return { error: 'The board is not ready yet.' };
    const moved = request.point && placedAt(request.point, spot, heading);
    return { id: heading.id, ...(moved && { placedAt: moved }) };
  };

  useClaimedEvent('add-heading', (data) => {
    const request = parseAddHeading(data);
    if (request) answerWith(data, add(request));
  });
}
