// The inspector's side of the frame hold: the controls the early script left (frameWrap.ts), taken once, and the
// browser's own animation frames for the inspector's work, which mustn't be held with the page's. A page with no early
// script (a published board's, or one that took the controls first) has its frames held by nobody.

import { FRAMES_KEY, type FrameControl } from './frameWrap.ts';

let taken: FrameControl | null | undefined;

const looksLikeControls = (v: unknown): v is FrameControl =>
  typeof v === 'object' &&
  v !== null &&
  ['hold', 'release', 'held', 'onChange', 'onFrame', 'frame'].every(
    (k) => typeof (v as Record<string, unknown>)[k] === 'function',
  );

/** The frame controls the early script left on `win`, taken off it so its page can't reach them after, or null. */
export function takeFrames(win: Window): FrameControl | null {
  try {
    const found: unknown = Reflect.get(win, FRAMES_KEY);
    Reflect.deleteProperty(win, FRAMES_KEY);
    return looksLikeControls(found) ? found : null;
  } catch {
    return null; // Nothing to take.
  }
}

/** The page's frame controls, or null, taken the first time. */
export function pageFrames(): FrameControl | null {
  if (taken === undefined) taken = takeFrames(window);
  return taken;
}

/** The next animation frame, the browser's own. */
export function nextFrame(fn: FrameRequestCallback): void {
  const control = pageFrames();
  if (control) control.frame(fn);
  else requestAnimationFrame(fn);
}
