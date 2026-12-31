import { newScreenName } from '../model/addPages.ts';
import type { FrameModel } from '../model/board.ts';
import { drawnFrame, whyNotHere } from '../model/drawnLanding.ts';
import { type Drawn, drawnFrom } from '../model/drawnSize.ts';
import { drawnBeside, type ScreenSize } from '../model/newScreen.ts';
import type { Point } from '../model/shapes.ts';
import { type Box, DEFAULT_DEVICE } from '../model/viewport.ts';
import type { AskRequest } from '../shared/claude.ts';
import { draftPage } from '../shared/drafts.ts';
import { cardHeights } from './cardHeights.ts';
import type { Tool } from './Stage.tsx';
import { screenDraw } from './screenDraw.ts';
import type { BoardApi } from './useBoard.ts';
import { useLatest } from './useLatest.ts';
import type { SelectionApi } from './useSelection.ts';

export const DRAFT_NOT_MADE = "Couldn't make a new draft. The canvas didn't save one, so nothing was added.";

export interface NewScreenOptions {
  boards: Pick<BoardApi, 'board' | 'sizes' | 'addDrawn'>;
  selection: Pick<SelectionApi, 'active' | 'selectItem'>;
  /** Ends undo's step, so adding the screen is one of its own. */
  checkpoint: () => void;
  /** Bring a screen into view, moving as little as can be. */
  reveal: (frame: FrameModel) => void;
  /** Something an add couldn't do, said to the person; `keep` leaves it until dismissed. */
  say: (message: string, keep?: boolean) => void;
  setTool: (tool: Tool) => void;
  /** The point of the board under a point of the window, or null off the board. */
  worldAt: (client: Point) => Point | null;
  /** Ask Claude: whether the request reached the server. */
  ask: (request: AskRequest) => Promise<boolean>;
  /** The canvas has no app (`--no-app`): a new screen can only be a draft. */
  noApp: boolean;
  /** Why Claude can't run here, if so. */
  unavailable: string | null;
}

export interface NewScreenApi extends Pick<NewScreenOptions, 'noApp' | 'unavailable'> {
  /** A screen showing `path` where it was drawn, which puts the Draw tool down. */
  addPage: (drawn: Drawn, path: string) => void;
  /** Open the form for a screen with its top left under this point of the window, at the size of the screen in use. */
  drawHere: (client: Point) => void;
  /** The form chose another size for that screen. */
  resizeHere: (anchor: Point, size: ScreenSize) => void;
  /** Where a screen of this size would land by the screen in use, on the board. */
  landing: (size: ScreenSize) => Box | null;
  /** A screen showing `path` at a size chosen by name, beside the screen in use, and brought into view. */
  addPageAtSize: (size: ScreenSize, path: string) => void;
  /**
   * A new draft where it was drawn, and Claude asked to make it what `prompt` says; with no prompt, an empty draft. Its
   * file is made now, so a rectangle given up leaves nothing.
   */
  addDraft: (drawn: Drawn, prompt: string) => Promise<void>;
  addDraftAtSize: (size: ScreenSize, prompt: string) => Promise<void>;
}

/** A draft's file on the server, or null if none was made. */
async function newDraftFile(): Promise<{ slug: string; name: string } | null> {
  try {
    const res = await fetch('/__canvas/api/drafts', { method: 'POST' });
    return res.ok ? ((await res.json()) as { slug: string; name: string }) : null;
  } catch {
    return null;
  }
}

/** New screens made from a size someone chose and what they said it shows (SPEC.md section 1b). */
export function useNewScreen(options: NewScreenOptions): NewScreenApi {
  const latest = useLatest(options);

  const whyNot = (box: Box): string | null => {
    const { board, sizes } = latest.current.boards;
    return board ? whyNotHere(board, sizes, cardHeights.all(), box) : null;
  };

  const chooseHere = (anchor: Point, size: ScreenSize) => {
    const drawn = drawnFrom(anchor, size);
    screenDraw.choose(drawn, anchor, whyNot(drawn.box));
  };

  /** Why it can't go there now, said; the board is read at the time, since it may have changed since it was drawn. */
  const refused = (drawn: Drawn): boolean => {
    const { boards, say } = latest.current;
    const why = whyNot(drawn.box);
    if (why) say(`The screen wasn't added: ${why}.`);
    return !boards.board || !!why;
  };

  /** Put it on the board, selected, as one step to undo. */
  const land = (drawn: Drawn, path: string, name: string): FrameModel | null => {
    if (refused(drawn)) return null;
    const { boards, selection, checkpoint } = latest.current;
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

  /** Ask for what was typed; a request that never got there hands the text back, since its form has gone. */
  const askFor = async (frame: FrameModel, prompt: string) => {
    const { ask, say } = latest.current;
    const { height } = frame;
    const target = {
      page: frame.path,
      device: frame.device,
      name: frame.name ?? frame.device,
      ...(height !== undefined && { height }),
    };
    const sent = await ask({ prompt, mode: 'change', target });
    if (!sent) say(`The request didn't reach Claude. Here is what you wrote, to copy: "${prompt}"`, true);
  };

  /** The draft's file, then its screen: `where` is asked again after the wait. The screen, if one was added. */
  const draft = async (where: () => Drawn | null, prompt: string): Promise<FrameModel | null> => {
    const before = where();
    if (!before || refused(before)) return null;
    const file = await newDraftFile();
    if (!file) {
      latest.current.say(DRAFT_NOT_MADE);
      return null;
    }
    const drawn = where();
    const frame = drawn && land(drawn, draftPage(file.slug), file.name);
    if (frame && prompt) void askFor(frame, prompt);
    return frame;
  };

  return {
    noApp: options.noApp,
    unavailable: options.unavailable,
    addPage: (drawn, path) => {
      if (land(drawn, path, newScreenName(path))) latest.current.setTool('inspect');
    },
    drawHere: (client) => {
      const anchor = latest.current.worldAt(client);
      const device = latest.current.selection.active?.device ?? DEFAULT_DEVICE.name;
      if (anchor) chooseHere(anchor, { device });
    },
    resizeHere: chooseHere,
    landing: (size) => beside(size)?.box ?? null,
    addPageAtSize: (size, path) => {
      const drawn = beside(size);
      const frame = drawn && land(drawn, path, newScreenName(path));
      if (frame) latest.current.reveal(frame);
    },
    addDraft: async (drawn, prompt) => {
      if (await draft(() => drawn, prompt)) latest.current.setTool('inspect');
    },
    addDraftAtSize: async (size, prompt) => {
      const frame = await draft(() => beside(size), prompt);
      if (frame) latest.current.reveal(frame);
    },
  };
}
