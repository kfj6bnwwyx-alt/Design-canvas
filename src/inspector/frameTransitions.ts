// A page can transition what the embed shield sets on its frames (embedShield.ts): with `transition: all …
// allow-discrete`, `pointer-events` changes as a discrete transition, halfway through, so a frame chosen would take no
// pointer for a moment after the board let it go, past the shield's two frames, and lose the wheel. Each such
// transition on a frame is finished as the shield changes, so its change is there at once; the page's other
// transitions go on as they were. Everything here is the page's to replace, so whatever it throws stops one call.

import { attempt } from './attempt.ts';

/** What the shield sets on frames. */
const OWN = new Set(['pointer-events']);
const EMBEDS = 'iframe, embed, object';

interface Transition {
  transitionProperty?: unknown;
  finish?: unknown;
}

/** Finishes the transitions of what the shield sets on the frames in `tree` (the page, or a component's own tree). */
export function finishShieldTransitions(tree: Document | ShadowRoot): void {
  const frames = attempt(() => [...tree.querySelectorAll(EMBEDS)], [] as Element[]);
  for (const frame of frames) {
    const running = attempt(() => [...(frame.getAnimations() as unknown as Iterable<unknown>)], [] as unknown[]);
    for (const animation of running) finishOwn(animation);
  }
}

function finishOwn(animation: unknown): void {
  if (typeof animation !== 'object' || animation === null) return;
  const { transitionProperty, finish } = animation as Transition;
  if (typeof transitionProperty !== 'string' || !OWN.has(transitionProperty) || typeof finish !== 'function') return;
  attempt(() => finish.call(animation), undefined);
}
