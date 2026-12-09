// Loaded by the page before any of its own scripts (server/inject.ts), as dist/inspector-early.js: puts holdable
// animation frames in place (frameWrap.ts), and a watch on the open shadow roots the page makes (shadowWrap.ts), for
// the inspector to take when it starts. Only in a framed page, since only
// the canvas holds anything, and never throwing into the page whatever it finds.

import { FRAMES_KEY, wrapFrames } from './frameWrap.ts';
import { ROOTS_KEY, wrapAttachShadow } from './shadowWrap.ts';

try {
  if (window.parent !== window && !Object.hasOwn(window, FRAMES_KEY)) {
    const control = wrapFrames(window);
    if (control) Object.defineProperty(window, FRAMES_KEY, { value: control, configurable: true });
  }
} catch {
  // A page that has made its window strange keeps its frames as they are.
}

try {
  if (window.parent !== window && !Object.hasOwn(window, ROOTS_KEY)) {
    const control = wrapAttachShadow(window);
    if (control) Object.defineProperty(window, ROOTS_KEY, { value: control, configurable: true });
  }
} catch {
  // A page that has made its window strange keeps its shadow roots unwatched.
}
