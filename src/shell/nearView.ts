// Whether a screen is in view or close to it, for one at rest: far from what's being looked at, it needs no frame for
// its snapshot (SnapshotView.tsx), and gets one as it comes near, before it can be seen.

import { type RefObject, useLayoutEffect, useRef, useState } from 'react';

/** How far out of view still counts as near, as a share of the stage's width and height on each side. */
export const NEAR_SHARE = 0.5;
/** How long a screen has been far before its frame goes, in ms: panning away and back loads nothing again. */
export const FAR_FOR = 5000;

type Edges = Pick<DOMRect, 'left' | 'top' | 'right' | 'bottom'>;

/** Whether a box is within `NEAR_SHARE` of the stage. */
export function isNear(box: Edges, stage: Edges): boolean {
  const x = (stage.right - stage.left) * NEAR_SHARE;
  const y = (stage.bottom - stage.top) * NEAR_SHARE;
  return (
    box.right > stage.left - x && box.left < stage.right + x && box.bottom > stage.top - y && box.top < stage.bottom + y
  );
}

/** Tells `say` true as soon as `el` comes near the stage, and false once it has been far for `FAR_FOR`. Returns a way to stop. */
export function watchNear(el: Element, stage: Element, say: (near: boolean) => void): () => void {
  let far: ReturnType<typeof setTimeout> | undefined;
  const observer = new IntersectionObserver(
    (entries) => {
      clearTimeout(far);
      if (entries[entries.length - 1].isIntersecting) say(true);
      else far = setTimeout(() => say(false), FAR_FOR);
    },
    { root: stage, rootMargin: `${NEAR_SHARE * 100}%` },
  );
  observer.observe(el);
  return () => {
    clearTimeout(far);
    observer.disconnect();
  };
}

/**
 * Whether `ref`'s element is near what's being looked at; always so when it isn't `watched`. Known before it's painted.
 * One that starts being watched keeps what it had until it has been measured, so what's there isn't taken out and put
 * back, and a new one has nothing before that, so what's far is never loaded at all.
 */
export function useNearView(ref: RefObject<Element | null>, watched: boolean): boolean {
  const [near, setNear] = useState<boolean | null>(null);
  const had = useRef(false);
  useLayoutEffect(() => {
    const el = ref.current;
    const stage = el?.closest('.stage');
    if (!watched || !el || !stage) return;
    setNear(isNear(el.getBoundingClientRect(), stage.getBoundingClientRect()));
    const stop = watchNear(el, stage, setNear);
    return () => {
      stop();
      setNear(null);
    };
  }, [ref, watched]);
  had.current = !watched || (near ?? had.current);
  return had.current;
}
