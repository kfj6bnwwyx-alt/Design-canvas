import { useEffect, useRef } from 'react';
import type { Board } from './board.ts';
import { boundsOf } from './boardLayout.ts';
import type { Size } from './camera.ts';
import type { useCamera } from './useCamera.ts';

/**
 * Fit everything when the board first loads (instantly), and after hiding or showing the UI (animated, alongside the
 * toolbar sliding away).
 */
export function useFitOnLoad(
  drawn: Board | null,
  sizes: Record<string, Size>,
  camera: Pick<ReturnType<typeof useCamera>, 'animateTo' | 'fitting' | 'jumpTo'>,
  uiHidden: boolean,
) {
  const loaded = !!drawn;
  const firstFit = useRef(true);
  // biome-ignore lint/correctness/useExhaustiveDependencies: runs on load and on UI toggle only, not on every board change
  useEffect(() => {
    if (!drawn) return;
    const v = camera.fitting(boundsOf(drawn, sizes), 1);
    if (!v) return;
    if (firstFit.current) {
      firstFit.current = false;
      camera.jumpTo(v);
    } else {
      camera.animateTo(v);
    }
  }, [loaded, uiHidden]);
}
