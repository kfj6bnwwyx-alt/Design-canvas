// Going through a board's screens one at a time: which one is shown, and the camera holding to it. Shared by the shell
// and the published viewer, so it knows nothing of either's state.

import { type RefObject, useEffect, useLayoutEffect, useMemo, useRef, useState } from 'react';
import { type Board, deviceOf, sizeOf } from './board.ts';
import type { Size } from './camera.ts';
import type { OutlineEntry } from './outline.ts';
import { restAfterGone } from './panelFocus.ts';
import { arrowStep, closesStep } from './stepKeys.ts';
import { type Step, settleStep, startAt, stepBy, stepsOf, stillAt } from './steps.ts';
import { hasOutlineRoom, hasRoom, heldView, OwnMoves, stepArea, viewOfStep } from './stepView.ts';
import type { CameraApi } from './useCamera.ts';
import { useLatest } from './useLatest.ts';
import type { Box } from './viewport.ts';

export interface StepOptions {
  entries: OutlineEntry[];
  board: Board | null;
  sizes: Record<string, Size>;
  stage: RefObject<HTMLElement | null>;
  camera: Pick<CameraApi, 'animateTo' | 'getView' | 'hold' | 'setView' | 'store'>;
  /** Told each screen as it's shown, and null once closed. */
  onStep?: (id: string | null) => void;
}

export interface StepApi {
  open: boolean;
  steps: Step[];
  current: Step | null;
  /** The shown screen's box in world px, for dimming everything else. */
  box: Box | null;
  /** Whether the stage is wide enough for the outline beside the screen. */
  outline: boolean;
  start: (selectedId: string | null) => void;
  go: (id: string) => void;
  by: (by: 1 | -1) => void;
  scroll: (dy: number) => void;
  close: () => void;
}

/** The stage's size while stepping, following it as the panel goes and the window is resized; null when not. */
function useStageSize(stage: RefObject<HTMLElement | null>, open: boolean): Size | null {
  const [size, setSize] = useState<Size | null>(null);
  useLayoutEffect(() => {
    const el = stage.current;
    if (!open || !el) return;
    const measure = () => {
      const { width, height } = el.getBoundingClientRect();
      setSize((was) => (was?.width === width && was.height === height ? was : { width, height }));
    };
    measure();
    const watch = new ResizeObserver(measure);
    watch.observe(el);
    return () => {
      watch.disconnect();
      setSize(null);
    };
  }, [stage, open]);
  return size;
}

/** Holds the camera to the shown screen, taking it there again when the screen's box or the stage's size changes. */
function useStepCamera(
  camera: StepOptions['camera'],
  id: string | null,
  box: Box | null,
  deviceHeight: number,
  size: Size | null,
  moves: OwnMoves,
): void {
  const latest = useLatest({ camera, box });
  /** How far down the shown page has been moved, in world px, and which screen that is of. */
  const down = useRef({ id: '', by: 0 });
  const { x, y, width, height } = box ?? {};
  // biome-ignore lint/correctness/useExhaustiveDependencies: the box's four numbers stand for it
  useLayoutEffect(() => {
    const { camera: cam, box: shown } = latest.current;
    // Closed, so that a tall page starts at its top the next time.
    if (!id) down.current = { id: '', by: 0 };
    if (!id || !shown || !size) return;
    const area = stepArea(size);
    if (!hasRoom(area)) return;
    const step = viewOfStep(shown, deviceHeight, area);
    const by = down.current.id === id ? down.current.by : 0;
    down.current = { id, by };
    cam.hold((want, now) => {
      const view = heldView(moves.asked(want, now), now, step, shown, area);
      down.current.by = (step.y - view.y) / step.z;
      return view;
    });
    moves.run(() => cam.animateTo({ ...step, y: step.y - by * step.z }));
  }, [id, x, y, width, height, deviceHeight, size, latest]);
}

/**
 * The step's keys pressed outside its dialog, on whatever stays usable beside it: the dialog stops its own, and a
 * screen's page never gets here.
 */
function useOutsideKeys(step: Pick<StepApi, 'open' | 'by' | 'close'>): void {
  const latest = useLatest(step);
  useEffect(() => {
    if (!step.open) return;
    const onKey = (e: KeyboardEvent) => {
      if (e.defaultPrevented) return;
      const by = arrowStep(e);
      if (by === null && !closesStep(e)) return;
      e.preventDefault();
      if (by === null) latest.current.close();
      else latest.current.by(by);
    };
    window.addEventListener('keydown', onKey);
    return () => window.removeEventListener('keydown', onKey);
  }, [step.open, latest]);
}

/**
 * Gives the focus back to what had it when stepping began, once that can be focused again. A tab or a button over the
 * board has been taken out and drawn anew by then: the focus rests instead.
 */
function focusAgain(before: Element | null): void {
  requestAnimationFrame(() => {
    if (!(before instanceof HTMLElement) || before === document.body) return;
    if (before.isConnected) before.focus();
    else restAfterGone(before);
  });
}

export function useStepThrough({ entries, board, sizes, stage, camera, onStep }: StepOptions): StepApi {
  const [chosen, setChosen] = useState<string | null>(null);
  const lastIndex = useRef(0);
  const opener = useRef<Element | null>(null);
  const [moves] = useState(() => new OwnMoves());
  const steps = useMemo(() => stepsOf(entries), [entries]);
  // Worked out as it's drawn, so a screen leaving the board never closes the mode for a frame.
  const id = chosen === null ? null : stillAt(steps, chosen, lastIndex.current);
  const current = steps.find((s) => s.id === id) ?? null;
  const open = current !== null;
  useLayoutEffect(() => {
    if (chosen === null) return;
    const settled = settleStep(steps, chosen, lastIndex.current);
    lastIndex.current = settled.index;
    if (settled.id !== chosen) setChosen(settled.id);
  }, [steps, chosen]);

  const frame = board?.frames.find((f) => f.id === id);
  const box = frame ? { x: frame.x, y: frame.y, ...sizeOf(frame, sizes) } : null;
  const size = useStageSize(stage, open);
  useStepCamera(camera, current?.id ?? null, box, frame ? deviceOf(frame).height : 0, size, moves);

  const latest = useLatest({ camera, onStep });
  const shownId = current?.id;
  useEffect(() => {
    if (shownId) latest.current.onStep?.(shownId);
  }, [shownId, latest]);
  useEffect(() => {
    if (!open) return;
    return () => {
      latest.current.camera.hold(null);
      latest.current.onStep?.(null);
      focusAgain(opener.current);
    };
  }, [open, latest]);

  const show = (next: string | null) => {
    if (next === null) return;
    lastIndex.current = steps.findIndex((s) => s.id === next);
    setChosen(next);
  };
  const by = (by: 1 | -1) => {
    if (id !== null) show(stepBy(steps, id, by));
  };
  const close = () => setChosen(null);
  useOutsideKeys({ open, by, close });
  return {
    open,
    steps,
    current,
    box,
    outline: !!size && hasOutlineRoom(size),
    start: (selectedId) => {
      opener.current = document.activeElement;
      show(startAt(steps, selectedId));
    },
    go: show,
    by,
    scroll: (dy) => moves.run(() => latest.current.camera.setView((v) => ({ ...v, y: v.y - dy }))),
    close,
  };
}
