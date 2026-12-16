import { useCallback, useLayoutEffect } from 'react';
import type { Board } from '../shell/board.ts';
import { fitBoard } from '../shell/fitBoard.ts';
import type { CameraApi } from '../shell/useCamera.ts';
import { stepZoom } from '../shell/viewport.ts';

/** The view of the whole board, documents' cards at their guessed height and headings at their size on screen. */
const fitAllOf = (camera: CameraApi, board: Board) => fitBoard(board, {}, (b) => camera.fitting(b, 1));

export type ZoomKey = 'zoom-in' | 'zoom-out' | 'zoom-100';

/** Zooming the board by a step or to 100%, and fitting the whole board, which it opens at. */
export function useViewerZoom(camera: CameraApi, board: Board) {
  const fitAll = useCallback(() => {
    const to = fitAllOf(camera, board);
    if (to) camera.animateTo(to);
  }, [camera, board]);

  // Open fitted to the whole board, at once.
  // biome-ignore lint/correctness/useExhaustiveDependencies: once, when the board is first drawn
  useLayoutEffect(() => {
    const to = fitAllOf(camera, board);
    if (to) camera.jumpTo(to);
  }, []);

  const zoom = useCallback(
    (key: ZoomKey) => camera.zoomTo((z) => (key === 'zoom-100' ? 1 : stepZoom(z, key === 'zoom-in' ? 1 : -1))),
    [camera],
  );
  return { zoom, fitAll };
}
