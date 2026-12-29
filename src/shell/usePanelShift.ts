import { type RefObject, useLayoutEffect, useRef } from 'react';
import { type PanelSeen, shiftedView, shiftFor } from './panelShift.ts';
import type { CameraApi } from './useCamera.ts';
import { useLatest } from './useLatest.ts';
import type { Box } from './viewport.ts';

interface Options extends PanelSeen {
  stage: RefObject<HTMLElement | null>;
  /** The board is drawn, and the stage with it. */
  drawn: boolean;
  camera: Pick<CameraApi, 'heading' | 'jumpTo' | 'animateTo'>;
  /** Fits the board again if it is still as the first fit left it, and says whether it did. */
  refit: () => boolean;
  /** The screens' boxes and the chosen one, in world px. */
  screens: () => Box[];
  chosen: () => Box | null;
}

/**
 * Keeps the board still on the window as Claude's panel comes or goes (panelShift.ts). A drag of its grabber or a
 * resize of the window that keeps the same panels is left alone: the board follows the edge.
 */
export function usePanelShift(options: Options): void {
  const { claude, hidden, stepping, settled, stage, drawn } = options;
  const latest = useLatest(options);
  /** The stage's left edge as last drawn: a drag moves it with nothing drawn again, so its size is watched too. */
  const left = useRef<number | null>(null);
  const seen = useRef<PanelSeen>({ claude, hidden, stepping, settled });

  useLayoutEffect(() => {
    const el = stage.current;
    if (!drawn || !el) return;
    const measure = () => {
      left.current = el.getBoundingClientRect().left;
    };
    measure();
    const watch = new ResizeObserver(measure);
    watch.observe(el);
    return () => watch.disconnect();
  }, [stage, drawn]);

  useLayoutEffect(() => {
    const before = seen.current;
    seen.current = { claude, hidden, stepping, settled };
    const rect = stage.current?.getBoundingClientRect();
    if (!rect) return;
    const moved = left.current === null ? 0 : rect.left - left.current;
    left.current = rect.left;
    const shift = shiftFor(before, seen.current);
    const { camera, refit, screens, chosen } = latest.current;
    if (shift === 'none' || (shift === 'settle' && refit()) || !moved) return;
    const view = camera.heading();
    const room = { width: rect.width, height: rect.height, chosen: chosen() };
    const to = shiftedView(view, moved, screens(), room);
    const kept = { ...view, x: view.x - moved };
    camera.jumpTo(kept);
    if (to.x !== kept.x) camera.animateTo(to);
  }, [claude, hidden, stepping, settled, stage, latest]);
}
