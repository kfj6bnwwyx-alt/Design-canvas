import { planSwap } from '../model/boardLayout.ts';
import { LABEL_SPACE } from '../model/viewport.ts';
import type { Inspectors } from './bridge.ts';
import { frameHearing } from './frameHearing.ts';
import { type FrameOrigins, frameUrl } from './frameOrigins.ts';
import { moveOf } from './screenMoves.ts';
import { frameOfSelection } from './selection.ts';
import { snapshotTrail } from './snapshotTrail.ts';
import { textHolds } from './textHolds.ts';
import type { BoardApi } from './useBoard.ts';
import type { CameraApi } from './useCamera.ts';
import type { SelectionApi } from './useSelection.ts';

export interface ScreenOptions {
  boards: Pick<BoardApi, 'board' | 'fitToPage' | 'removeFrames' | 'renameVariant' | 'resizeFrame' | 'updateFrame'>;
  camera: Pick<CameraApi, 'animateTo' | 'fitting'>;
  selection: Pick<SelectionApi, 'selectItem' | 'selection'>;
  inspectors: Inspectors;
  origins: FrameOrigins | null;
  pageLeaving: (frameId: string) => void;
}

export interface ScreenActions {
  /** A variant's name is its variant's; any other screen's is its own. */
  renameFrame: (frameId: string, name: string) => void;
  fitFrame: (frameId: string) => void;
  /** Load the screen's page again, which works for a page with no inspector to ask (`reload` is asked of one). */
  reloadFrame: (frameId: string) => void;
  resizeFrame: (frameId: string, device: string) => void;
  navigate: (frameId: string, to: string) => void;
  /** Screens showing one page go to another: a draft became a real page. */
  /** Show `to` on the screens that show `from`. False, with nothing done, while there is no board yet. */
  swapPage: (from: string, to: string) => boolean;
  /** Show a page's file again in the screens on it, except one that already shows the change. */
  reloadPage: (page: string, except?: string) => void;
}

/** What can be done to a screen: its name, its size, and the page it shows. */
export function screenActions(opts: ScreenOptions): ScreenActions {
  const { boards, camera, selection, inspectors } = opts;
  const { board } = boards;
  const find = (frameId: string) => board?.frames.find((f) => f.id === frameId);

  const navigate = (frameId: string, to: string) => {
    const path = to.startsWith('/') ? to : `/${to}`;
    // Sent there by hand: no link of a snapshot's is owed to its live page any more.
    snapshotTrail.forget(frameId);
    const move = moveOf(find(frameId)?.path, path);
    // A hash-only move is the same document: nothing will say hello, so the screen isn't muted to wait for one.
    if (move !== 'within') {
      opts.pageLeaving(frameId);
      inspectors.leaving(frameId);
    }
    boards.updateFrame(frameId, { path });
    // The same address with a hash loads nothing; the page is asked to reload itself.
    if (move === 'reload') inspectors.send(frameId, { type: 'reload' });
    // Allowed across origins: the shell can send its frame elsewhere, though it can't read the frame.
    else if (opts.origins) {
      const live = inspectors.iframe(frameId)?.contentWindow;
      if (live && move === 'within') frameHearing.movingWithin(frameId);
      live?.location.replace(frameUrl(opts.origins, path));
    }
  };

  return {
    navigate,
    renameFrame: (frameId, name) => {
      if (find(frameId)?.variant) boards.renameVariant(frameId, name);
      else boards.updateFrame(frameId, { name });
    },
    reloadFrame: (frameId) => {
      const path = find(frameId)?.path;
      if (!path || !opts.origins) return;
      opts.pageLeaving(frameId);
      inspectors.leaving(frameId);
      inspectors.iframe(frameId)?.contentWindow?.location.replace(frameUrl(opts.origins, path));
    },
    fitFrame: (frameId) => {
      boards.fitToPage(frameId);
      inspectors.send(frameId, { type: 'fit-height' });
    },
    resizeFrame: (frameId, device) => {
      const frame = find(frameId);
      const to = boards.resizeFrame(frameId, device);
      // With one screen the camera follows it; with several it stays put, as in Figma.
      if (!frame || !to || board?.frames.length !== 1) return;
      const box = { x: frame.x, y: frame.y - LABEL_SPACE, width: to.width, height: to.height + LABEL_SPACE };
      const v = camera.fitting(box, 1);
      if (v) camera.animateTo(v);
    },
    swapPage: (from, to) => {
      if (!board) return false;
      const { move, drop } = planSwap(board.frames, from, to);
      for (const frame of move) navigate(frame.id, to);
      if (!drop.length) return true;
      const id = frameOfSelection(selection.selection);
      const stays = drop.find((d) => d.frame.id === id)?.stays;
      if (stays) selection.selectItem({ kind: 'frame', id: stays.id });
      boards.removeFrames(drop.map((d) => d.frame.id));
      return true;
    },
    reloadPage: (page, except) => {
      for (const frame of board?.frames ?? []) {
        // Text being typed on the screen isn't lost: the load waits for it (textHolds.ts).
        if (frame.path === page && frame.id !== except && !textHolds.holds(frame.id)) navigate(frame.id, page);
      }
    },
  };
}
