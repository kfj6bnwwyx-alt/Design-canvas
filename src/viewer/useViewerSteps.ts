// Stepping through a published board (shell/useStepThrough.ts): where it starts, what it closes as it does, and the
// screen's place in the board's address.

import { type RefObject, useEffect } from 'react';
import type { PublishedBoard } from '../shared/published.ts';
import type { OutlineEntry } from '../shell/outline.ts';
import type { CameraApi } from '../shell/useCamera.ts';
import { useLatest } from '../shell/useLatest.ts';
import { type StepApi, useStepThrough } from '../shell/useStepThrough.ts';
import { arrowStep } from './stepKeys.ts';
import { stepInHash, withStep } from './stepLink.ts';

/** A published screen's size is its own: none is measured here. */
const NO_SIZES = {};

interface Options {
  published: PublishedBoard;
  entries: OutlineEntry[];
  stage: RefObject<HTMLElement | null>;
  camera: CameraApi;
  /** The screen to start at, if it's one: what's open, picked in, or last picked in the outline. */
  selected: string | null;
  /** Closes what would be behind the step: an open document, a comment being written, an open screen. */
  closeOthers: () => void;
}

/** In place, so Back leaves the board as it did before. */
function showInAddress(id: string | null): void {
  history.replaceState(history.state, '', withStep(location.href, id));
}

export function useViewerSteps({ published, entries, stage, camera, selected, closeOthers }: Options) {
  const step = useStepThrough({
    entries,
    board: published.board,
    sizes: NO_SIZES,
    stage,
    camera,
    onStep: showInAddress,
  });
  const startAt = (id: string | null) => {
    closeOthers();
    step.start(id);
  };
  useLinkedStep(step, startAt);
  useStepArrows(step);
  return { step, canStep: step.steps.length > 0, toggle: () => (step.open ? step.close() : startAt(selected)) };
}

/** A board opened at a link to one of its screens starts there; any other id is nothing. */
function useLinkedStep(step: StepApi, startAt: (id: string) => void): void {
  // biome-ignore lint/correctness/useExhaustiveDependencies: once, as the board opens
  useEffect(() => {
    const id = stepInHash(location.hash);
    if (id !== null && step.steps.some((s) => s.id === id)) startAt(id);
  }, []);
}

/** The arrows go on stepping once a control outside the dialog has the focus; the dialog's own never reach here. */
function useStepArrows(step: StepApi): void {
  const latest = useLatest(step);
  useEffect(() => {
    if (!step.open) return;
    const onKey = (e: KeyboardEvent) => {
      const by = e.defaultPrevented ? null : arrowStep(e);
      if (by === null) return;
      e.preventDefault();
      latest.current.by(by);
    };
    window.addEventListener('keydown', onKey);
    return () => window.removeEventListener('keydown', onKey);
  }, [step.open, latest]);
}
