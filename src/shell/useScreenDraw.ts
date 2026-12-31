import { type PointerEvent, type RefObject, useEffect } from 'react';
import { snapDrawn } from '../model/drawnSize.ts';
import type { Box, View } from '../model/viewport.ts';
import { worldPointOf } from './linkPoints.ts';
import { trackPointer } from './pointerDrag.ts';
import { screenDraw } from './screenDraw.ts';
import { useLatest } from './useLatest.ts';

interface Options {
  viewport: RefObject<HTMLElement | null>;
  view: View;
  /** The Draw tool is in hand. */
  drawing: boolean;
  canPan: boolean;
  /** Why a screen can't be added as this box, or null. */
  whyNot: (box: Box) => string | null;
}

/** A press on the board itself, or on something in it, and not on what's drawn over it (pins, notices, the form). */
const onTheBoard = (target: EventTarget, stage: Element) =>
  target === stage || (target instanceof Element && !!target.closest('.world'));

/** Drawing a screen with the Draw tool, which takes every press on the board, wherever it lands. */
export function useScreenDraw({ viewport, view, drawing, canPan, whyNot }: Options) {
  const latest = useLatest({ view, whyNot });

  // The tool put down takes what was being drawn with it.
  useEffect(() => {
    if (!drawing) screenDraw.cancel();
  }, [drawing]);

  return (e: PointerEvent<HTMLElement>) => {
    if (!drawing || canPan || e.button !== 0 || !onTheBoard(e.target, e.currentTarget)) return;
    e.stopPropagation();
    e.preventDefault();
    const at = (p: { clientX: number; clientY: number }) =>
      worldPointOf(p, viewport.current?.getBoundingClientRect(), latest.current.view);
    const anchor = at(e);
    const move = (ev: globalThis.PointerEvent) => {
      const drawn = snapDrawn(anchor, at(ev), latest.current.view.z);
      screenDraw.change(drawn, drawn.tooSmall ? null : latest.current.whyNot(drawn.box));
    };
    const stop = trackPointer(e, move, (ev) => {
      if (ev.type !== 'pointerup') return screenDraw.clear();
      move(ev as globalThis.PointerEvent);
      screenDraw.release();
    });
    screenDraw.begin(stop);
  };
}
