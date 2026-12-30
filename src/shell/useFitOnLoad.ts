import { useCallback, useEffect, useRef } from 'react';
import type { Board } from './board.ts';
import type { Size } from './camera.ts';
import { fitBoard } from './fitBoard.ts';
import type { CameraApi } from './useCamera.ts';
import { useLatest } from './useLatest.ts';
import type { View } from './viewport.ts';

const sameView = (a: View, b: View) => a.x === b.x && a.y === b.y && a.z === b.z;

/**
 * Fit everything when the board first loads (instantly), and after hiding or showing the UI (animated, alongside the
 * toolbar sliding away).
 *
 * `refit` is for Claude's panel opening by itself a moment later: it fits the first look again, for the stage as it
 * ends up, while the person has neither moved the board nor pressed anything.
 */
export function useFitOnLoad(
  drawn: Board | null,
  sizes: Record<string, Size>,
  camera: Pick<CameraApi, 'animateTo' | 'fitting' | 'getView' | 'jumpTo'>,
  uiHidden: boolean,
): { refit: () => boolean } {
  const loaded = !!drawn;
  /** Where the first fit left the board; null before it. */
  const first = useRef<View | null>(null);
  const touched = useRef(false);
  const latest = useLatest({ drawn, sizes, camera });

  const wholeBoard = useCallback(() => {
    const { drawn, sizes, camera } = latest.current;
    return drawn && fitBoard(drawn, sizes, (b) => camera.fitting(b, 1));
  }, [latest]);

  useEffect(() => {
    const touch = () => {
      touched.current = true;
    };
    window.addEventListener('pointerdown', touch, true);
    window.addEventListener('keydown', touch, true);
    return () => {
      window.removeEventListener('pointerdown', touch, true);
      window.removeEventListener('keydown', touch, true);
    };
  }, []);

  // biome-ignore lint/correctness/useExhaustiveDependencies: runs on load and on UI toggle only, not on every board change
  useEffect(() => {
    const v = wholeBoard();
    if (!v) return;
    if (first.current) {
      camera.animateTo(v);
    } else {
      camera.jumpTo(v);
      first.current = camera.getView();
    }
  }, [loaded, uiHidden]);

  const refit = useCallback(() => {
    const { camera } = latest.current;
    if (!first.current || touched.current || !sameView(camera.getView(), first.current)) return false;
    const v = wholeBoard();
    if (!v) return false;
    camera.jumpTo(v);
    first.current = camera.getView();
    return true;
  }, [latest, wholeBoard]);

  return { refit };
}
