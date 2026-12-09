import { useCallback, useLayoutEffect } from 'react';
import type { Board } from '../shell/board.ts';
import { boundsOf } from '../shell/boardLayout.ts';
import type { CameraApi } from '../shell/useCamera.ts';
import { stepZoom } from '../shell/viewport.ts';

/** The whole board's box, documents' cards included at their guessed height. */
const boundsOfAll = (board: Board) => boundsOf(board, {});

export type ZoomKey = 'zoom-in' | 'zoom-out' | 'zoom-100';

/** Zooming the board by a step or to 100%, and fitting the whole board, which it opens at. */
export function useViewerZoom(camera: CameraApi, board: Board) {
  const fitAll = useCallback(() => {
    const to = camera.fitting(boundsOfAll(board), 1);
    if (to) camera.animateTo(to);
  }, [camera, board]);

  // Open fitted to the whole board, at once.
  // biome-ignore lint/correctness/useExhaustiveDependencies: once, when the board is first drawn
  useLayoutEffect(() => {
    const to = camera.fitting(boundsOfAll(board), 1);
    if (to) camera.jumpTo(to);
  }, []);

  const zoom = useCallback(
    (key: ZoomKey) => camera.zoomTo((z) => (key === 'zoom-100' ? 1 : stepZoom(z, key === 'zoom-in' ? 1 : -1))),
    [camera],
  );
  return { zoom, fitAll };
}
