import { pageName } from './addPages.ts';
import type { FrameModel } from './board.ts';
import { cardHeights } from './cardHeights.ts';
import { drawnFrame, whyNotHere } from './drawnLanding.ts';
import type { Drawn } from './drawnSize.ts';
import { drawnBeside, type ScreenSize } from './newScreen.ts';
import type { Tool } from './Stage.tsx';
import type { BoardApi } from './useBoard.ts';
import { useLatest } from './useLatest.ts';
import type { SelectionApi } from './useSelection.ts';

export interface NewScreenOptions {
  boards: Pick<BoardApi, 'board' | 'sizes' | 'addDrawn'>;
  selection: Pick<SelectionApi, 'active' | 'selectItem'>;
  /** Ends undo's step, so adding the screen is one of its own. */
  checkpoint: () => void;
  /** Bring a screen into view, moving as little as can be. */
  reveal: (frame: FrameModel) => void;
  /** Something an add couldn't do, said to the person. */
  say: (message: string) => void;
  setTool: (tool: Tool) => void;
}

export interface NewScreenApi {
  /** A screen showing `path` where it was drawn, which puts the Draw tool down. */
  addPage: (drawn: Drawn, path: string) => void;
  /** A screen showing `path` at a size chosen by name, beside the screen in use, and brought into view. */
  addPageAtSize: (size: ScreenSize, path: string) => void;
}

/** New screens made from a size someone chose and what they said it shows (SPEC.md section 1b). */
export function useNewScreen(options: NewScreenOptions): NewScreenApi {
  const latest = useLatest(options);

  /** Put it on the board, selected, as one step to undo. The board is read now: it may have changed since it was drawn. */
  const land = (drawn: Drawn, path: string, name: string): FrameModel | null => {
    const { boards, selection, checkpoint, say } = latest.current;
    if (!boards.board) return null;
    const why = whyNotHere(boards.board, boards.sizes, cardHeights.all(), drawn.box);
    if (why) {
      say(`The screen wasn't added: ${why}.`);
      return null;
    }
    checkpoint();
    const frame = boards.addDrawn(drawnFrame(drawn, path, name));
    if (frame) selection.selectItem({ kind: 'frame', id: frame.id });
    return frame;
  };

  const beside = (size: ScreenSize): Drawn | null => {
    const { boards, selection } = latest.current;
    const { active } = selection;
    return boards.board && active ? drawnBeside(boards.board, boards.sizes, cardHeights.all(), active, size) : null;
  };

  return {
    addPage: (drawn, path) => {
      if (land(drawn, path, pageName(path))) latest.current.setTool('inspect');
    },
    addPageAtSize: (size, path) => {
      const drawn = beside(size);
      const frame = drawn && land(drawn, path, pageName(path));
      if (frame) latest.current.reveal(frame);
    },
  };
}
