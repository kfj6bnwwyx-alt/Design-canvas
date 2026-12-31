import { type RefObject, useEffect, useLayoutEffect, useRef } from 'react';
import type { Box } from '../model/viewport.ts';
import { keptView, type PanelSeen, shiftedView, shiftFor, uncoveredView } from './panelShift.ts';
import { watchPress } from './pressWatch.ts';
import type { CameraApi } from './useCamera.ts';
import { useLatest } from './useLatest.ts';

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
 * resize of the window that keeps the same panels is left alone: the board follows the edge. With a press held, the
 * board only stays still: sliding it would take what's held along. As a step through closes, the screen it was on is
 * brought in where the panels cut it.
 */
export function usePanelShift(options: Options): void {
  const { claude, hidden, stepping, settled, stage, drawn } = options;
  const latest = useLatest(options);
  /** The stage's left edge as last drawn: a drag moves it with nothing drawn again, so its size is watched too. */
  const left = useRef<number | null>(null);
  const seen = useRef<PanelSeen>({ claude, hidden, stepping, settled });
  const press = useRef<ReturnType<typeof watchPress> | null>(null);
  useEffect(() => {
    press.current = watchPress(window);
    return press.current.stop;
  }, []);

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
    const kept = keptView(view, moved);
    const to = press.current?.held() ? kept : shiftedView(view, moved, screens(), room);
    camera.jumpTo(kept);
    if (to.x !== kept.x) camera.animateTo(to);
  }, [claude, hidden, stepping, settled, stage, latest]);

  // Not a layout effect: the step's hold on the camera is let go after those (useStepThrough.ts).
  const stepped = useRef(stepping);
  useEffect(() => {
    const closed = stepped.current && !stepping;
    stepped.current = stepping;
    const rect = stage.current?.getBoundingClientRect();
    const { camera, chosen } = latest.current;
    const box = closed ? chosen() : null;
    const to = box && rect ? uncoveredView(camera.heading(), box, rect) : null;
    if (to) camera.animateTo(to);
  }, [stepping, stage, latest]);
}
