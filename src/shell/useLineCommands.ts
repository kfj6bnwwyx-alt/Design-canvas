import type { ConnectorEnd } from '../model/board.ts';
import { canConnect } from '../model/connectors.ts';
import { endOnElement, type Found, isError, pointFor, thingFor } from '../model/lineCommands.ts';
import { type DrawLineRequest, type LineEndRequest, parseDrawLine, parseRemoveLine } from '../shared/lineCommands.ts';
import type { ShellOutcome } from '../shared/outcome.ts';
import type { Inspectors } from './bridge.ts';
import { answerWith } from './proposals.ts';
import type { BoardApi } from './useBoard.ts';
import { useClaimedEvent } from './useClaimedEvent.ts';
import { useDescribe } from './useDescribe.ts';
import { useLatest } from './useLatest.ts';

interface Options {
  boards: Pick<BoardApi, 'addConnector' | 'board' | 'removeItem' | 'updateConnector'>;
  inspectors: Inspectors;
  /** So that what Claude does is a step of its own to undo. */
  checkpoint: () => void;
}

/** Claude drawing and removing lines over MCP. Returns the handler for the inspectors' `described` replies. */
export function useLineCommands(options: Options) {
  const latest = useLatest(options);
  const { snapshotOf, onDescribed } = useDescribe(options.inspectors, 'l');

  /** One end as the board keeps it: on the thing it names, or on the element its screen finds there. */
  const endFor = async (end: LineEndRequest): Promise<Found<ConnectorEnd>> => {
    const board = latest.current.boards.board;
    if (!board) return { error: 'The board is not ready yet.' };
    if ('point' in end) return pointFor(board, end.point);
    const thing = thingFor(board, end);
    if (isError(thing)) return thing;
    if (!thing.frame || !thing.selector) return { item: thing.item };
    const element = await snapshotOf(thing.frame.id, thing.selector);
    if (!element)
      return { error: `No element on ${thing.frame.path} matches ${thing.selector}, as its screen shows it now.` };
    return endOnElement(thing.item, element);
  };

  const draw = async (r: DrawLineRequest): Promise<ShellOutcome> => {
    const from = await endFor(r.from);
    if (isError(from)) return from;
    const to = await endFor(r.to);
    if (isError(to)) return to;
    if (!canConnect(from, to)) return { error: 'A line needs two different ends.' };
    const { boards, checkpoint } = latest.current;
    checkpoint();
    const line = boards.addConnector(from, to);
    if (!line) return { error: 'The board has no room for another line.' };
    const { label, arrow, dash } = r;
    if (label || arrow || dash)
      boards.updateConnector(line.id, { ...(label && { label }), ...(arrow && { arrow }), ...(dash && { dash }) });
    return { id: line.id };
  };

  const remove = async (id: string): Promise<ShellOutcome> => {
    const { boards, checkpoint } = latest.current;
    if (!boards.board?.connectors.some((c) => c.id === id)) return { error: `No line ${id}. See get_board_notes.` };
    checkpoint();
    boards.removeItem({ kind: 'connector', id });
    return {};
  };

  useClaimedEvent('draw-line', (data) => {
    const r = parseDrawLine(data);
    if (r) answerWith(data, draw(r));
  });

  useClaimedEvent('remove-line', (data) => {
    const r = parseRemoveLine(data);
    if (r) answerWith(data, remove(r.id));
  });

  return onDescribed;
}
