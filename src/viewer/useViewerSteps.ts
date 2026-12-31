// Stepping through a published board (shell/useStepThrough.ts): where it starts, what it closes as it does, and the
// screen's place in the board's address.

import { type RefObject, useEffect } from 'react';
import type { PublishedBoard } from '../model/publishedBoard.ts';
import type { OutlineEntry } from '../shell/outline.ts';
import type { CameraApi } from '../shell/useCamera.ts';
import { useLatest } from '../shell/useLatest.ts';
import { type StepApi, useStepThrough } from '../shell/useStepThrough.ts';
import { putInAddress, stepInHash } from './stepLink.ts';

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
  /** Told each screen as it's shown: the outline's picked entry, so that stepping again starts there. */
  mark: (id: string) => void;
}

export function useViewerSteps({ published, entries, stage, camera, selected, closeOthers, mark }: Options) {
  const step = useStepThrough({
    entries,
    board: published.board,
    sizes: NO_SIZES,
    stage,
    camera,
    onStep: (id) => {
      putInAddress(history, location.href, id);
      if (id) mark(id);
    },
  });
  const startAt = (id: string | null) => {
    closeOthers();
    step.start(id);
  };
  useLinkedStep(step, startAt);
  return {
    step,
    canStep: step.steps.length > 0,
    toggle: () => (step.open ? step.close() : startAt(selected)),
    /** While stepping, goes to a screen if it's one of the steps. */
    showScreen: (id: string | null) => {
      if (step.open && step.steps.some((s) => s.id === id)) step.go(id as string);
    },
  };
}

/**
 * A board opened at a link to one of its screens, or given one while open, steps to it; an address with any other id,
 * or none, leaves things as they are.
 */
function useLinkedStep(step: StepApi, startAt: (id: string) => void): void {
  const latest = useLatest({ step, startAt });
  useEffect(() => {
    const follow = () => {
      const { step, startAt } = latest.current;
      const id = stepInHash(location.hash);
      if (id === null || !step.steps.some((s) => s.id === id)) return;
      if (step.open) step.go(id);
      else startAt(id);
    };
    follow();
    window.addEventListener('hashchange', follow);
    return () => window.removeEventListener('hashchange', follow);
  }, [latest]);
}
