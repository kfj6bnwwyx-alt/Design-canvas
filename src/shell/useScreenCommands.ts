import { screensToRemove } from '../model/boardArrange.ts';
import type { Action } from '../shared/input.ts';
import { type ArrangeRequest, parseArrange, parseRemoveScreens } from '../shared/screenCommands.ts';
import { frameOfSelection } from './selection.ts';
import { useServerEvent } from './serverEvents.ts';
import type { BoardApi } from './useBoard.ts';
import { useLatest } from './useLatest.ts';
import type { SelectionApi } from './useSelection.ts';

/** Long enough for new screens to load and take their pages' heights, which the first layout can't know. */
const SETTLE = 1200;
/** Long enough for the new layout to be what a fit measures. */
const NEXT_DRAW = 60;

interface Options {
  boards: Pick<BoardApi, 'arrange' | 'board' | 'removeFrames'>;
  selection: Pick<SelectionApi, 'selection' | 'setSelection'>;
  /** So that what Claude does is a step of its own to undo. */
  checkpoint: () => void;
  run: (action: Action) => void;
  hideUi: () => void;
}

/** Claude arranging the board over MCP: what it asks for arrives as server events. */
export function useScreenCommands(options: Options): void {
  const latest = useLatest(options);

  const arrange = (request: ArrangeRequest) => {
    const apply = () => {
      latest.current.boards.arrange(request);
      setTimeout(() => latest.current.run('zoom-fit'), NEXT_DRAW);
    };
    latest.current.checkpoint();
    apply();
    setTimeout(apply, SETTLE);
    if (request.hideControls) latest.current.hideUi();
  };

  useServerEvent('arrange-screens', (data) => {
    const request = parseArrange(data);
    if (request) arrange(request);
  });

  useServerEvent('remove-screens', (data) => {
    const request = parseRemoveScreens(data);
    if (!request?.page) return;
    const { boards, selection, checkpoint } = latest.current;
    const ids = screensToRemove(boards.board?.frames ?? [], request.page, request.device, request.frameId).map(
      (f) => f.id,
    );
    if (!ids.length) return;
    checkpoint();
    if (ids.includes(frameOfSelection(selection.selection) ?? '')) selection.setSelection(null);
    boards.removeFrames(ids);
  });
}
