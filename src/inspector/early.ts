// Loaded by the page before any of its own scripts (server/inject.ts), as dist/inspector-early.js: puts holdable
// animation frames in place (frameWrap.ts), and a watch on the open shadow roots the page makes (shadowWrap.ts), for
// the inspector to take when it starts. Only in a framed page, since only
// the canvas holds anything, and never throwing into the page whatever it finds.

import { FRAMES_KEY, wrapFrames } from './frameWrap.ts';
import { keepForms } from './keepForms.ts';
import { type Keeping, keepInCanvas } from './keepInCanvas.ts';
import { keepOpened } from './keepOpened.ts';
import { ROOTS_KEY, wrapAttachShadow } from './shadowWrap.ts';

// For a site under review this does one thing only, since that site isn't the person's to hold or watch: it keeps
// the site's own scripts from taking the screen out of the canvas.
const reviewed = document.currentScript?.getAttribute('data-review-origin');
const holding = window.parent !== window && !reviewed;

for (const keep of [keepInCanvas, keepOpened, keepForms]) {
  try {
    if (window.parent !== window && reviewed) keep(window as Window & typeof globalThis & Keeping, reviewed);
  } catch {
    // A page that has made its window strange goes where it says.
  }
}

try {
  if (holding && !Object.hasOwn(window, FRAMES_KEY)) {
    const control = wrapFrames(window);
    if (control) Object.defineProperty(window, FRAMES_KEY, { value: control, configurable: true });
  }
} catch {
  // A page that has made its window strange keeps its frames as they are.
}

try {
  if (holding && !Object.hasOwn(window, ROOTS_KEY)) {
    const control = wrapAttachShadow(window);
    if (control) Object.defineProperty(window, ROOTS_KEY, { value: control, configurable: true });
  }
} catch {
  // A page that has made its window strange keeps its shadow roots unwatched.
}
