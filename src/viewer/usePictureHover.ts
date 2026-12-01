import { type MouseEvent, type PointerEvent, useCallback, useEffect, useState } from 'react';
import type { ElementSnapshot } from '../shared/protocol.ts';
import { elementUnder, type Size, screenSpot } from './pictureSpot.ts';

interface Options {
  /** Whether the pointer is finding elements: the shield is one that picks. */
  active: boolean;
  elements: ElementSnapshot[] | null;
  screen: Size;
  picture: Size;
  /** The pointer is over the picture: time to read its file if that hasn't been. */
  wake: () => void;
}

/** A press on the shield doesn't focus it, and lets go of what had focus, so the board's keys apply. */
function keepFocusOff(e: MouseEvent): void {
  e.preventDefault();
  if (document.activeElement instanceof HTMLElement) document.activeElement.blur();
}

/** The element under the pointer on a saved picture, and the handlers for the shield that finds it. */
export function usePictureHover({ active, elements, screen, picture, wake }: Options) {
  const [hovered, setHovered] = useState<ElementSnapshot | null>(null);
  const clear = useCallback(() => setHovered(null), []);
  // Another tool takes the pointer: nothing is under it any more.
  useEffect(() => {
    if (!active) setHovered(null);
  }, [active]);
  const onPointerMove = (e: PointerEvent<HTMLElement>) => {
    wake();
    const at = screenSpot({ x: e.clientX, y: e.clientY }, e.currentTarget.getBoundingClientRect(), screen);
    setHovered(elementUnder(elements, at, screen, picture));
  };
  // The shield doesn't take focus from a press: Enter and ⇧Enter then walk the tree, rather than press the shield again.
  const handlers = active
    ? {
        onPointerEnter: wake,
        onPointerMove,
        onPointerLeave: clear,
        onBlur: clear,
        onMouseDown: keepFocusOff,
      }
    : {};
  return { hovered: active ? hovered : null, handlers };
}
