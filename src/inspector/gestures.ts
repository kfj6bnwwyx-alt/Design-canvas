import { type Action, keyBelongsToTarget, matchShortcut, normalizeWheel, runsOnRepeat } from '../shared/input.ts';
import type { InspectMode, InspectorMessage } from '../shared/protocol.ts';
import { nestedScroller } from './scroll.ts';

type Send = (msg: InspectorMessage) => void;

const CAPTURE = true;

/**
 * Canvas navigation belongs to the shell even with the pointer or focus in the
 * page: wheel (pan and pinch zoom), middle-drag, Space and the canvas
 * shortcuts are forwarded. In Interact mode the page keeps plain scrolling and
 * plain keys; only zoom and ⌘ shortcuts are forwarded. In Inspect mode a wheel
 * over a scroll box inside the page (a list, a panel) scrolls it while it can.
 *
 * Install before the picker: its Inspect-mode blocker would otherwise swallow
 * middle-button presses.
 */
export function forwardCanvasGestures(
  send: Send,
  mode: () => InspectMode,
  /** The shortcuts this board has; the rest are left to the page. */
  forwards: (action: Action) => boolean = () => true,
): void {
  const endDrag = forwardMiddleDrag(send);
  forwardWheel(send, mode);
  const releaseSpace = forwardKeys(send, mode, forwards);
  // Ends every gesture in flight: the window lost focus, or the tab was hidden. A key released after focus left the page never sends keyup here.
  const endGestures = () => {
    endDrag();
    releaseSpace();
  };
  window.addEventListener('blur', endGestures);
  document.addEventListener('visibilitychange', () => {
    if (document.hidden) endGestures();
  });
}

/** Middle-button drags pan the canvas. Returns how to end one in flight. */
function forwardMiddleDrag(send: Send): () => void {
  let middle: { x: number; y: number } | null = null;
  const end = () => {
    middle = null;
  };
  window.addEventListener(
    'pointerdown',
    (e) => {
      if (e.button !== 1) return;
      e.preventDefault(); // no autoscroll
      e.stopImmediatePropagation();
      middle = { x: e.screenX, y: e.screenY };
      // Keep receiving moves after the pointer leaves the frame.
      document.documentElement.setPointerCapture(e.pointerId);
    },
    CAPTURE,
  );
  window.addEventListener(
    'pointermove',
    (e) => {
      if (!middle) return;
      // Screen deltas: page client coords shift as the canvas pans under the pointer.
      send({ type: 'pan-by', dx: e.screenX - middle.x, dy: e.screenY - middle.y });
      middle = { x: e.screenX, y: e.screenY };
    },
    CAPTURE,
  );
  window.addEventListener(
    'pointerup',
    (e) => {
      if (e.button === 1) end();
    },
    CAPTURE,
  );
  window.addEventListener('pointercancel', end, CAPTURE);
  document.documentElement.addEventListener('lostpointercapture', end);
  window.addEventListener(
    'auxclick',
    (e) => {
      if (e.button === 1) e.preventDefault();
    },
    CAPTURE,
  );
  return end;
}

function forwardWheel(send: Send, mode: () => InspectMode): void {
  window.addEventListener(
    'wheel',
    (e) => {
      const wheel = normalizeWheel(e);
      if (mode() === 'interact' && !wheel.zoom) return;
      // Zoom always goes to the canvas; a plain wheel scrolls a nested box that still can.
      if (!wheel.zoom && nestedScroller(e.target, wheel.dx, wheel.dy)) return;
      e.preventDefault();
      send({ type: 'wheel', wheel, x: e.clientX, y: e.clientY });
    },
    { passive: false, capture: CAPTURE },
  );
}

/** Space and the canvas shortcuts. Returns how to let go of Space, for when its keyup won't come. */
function forwardKeys(send: Send, mode: () => InspectMode, forwards: (action: Action) => boolean): () => void {
  // Whether we told the shell Space is down, so focus loss can release it.
  let spaceDown = false;
  const releaseSpace = () => {
    if (!spaceDown) return;
    spaceDown = false;
    send({ type: 'pan-key', down: false });
  };
  window.addEventListener(
    'keydown',
    (e) => {
      if (e.repeat && e.code === 'Space') {
        e.preventDefault();
        return;
      }
      if (keyBelongsToTarget(e.target, e)) return;
      if (e.code === 'Space') {
        e.preventDefault(); // no page scroll while panning
        spaceDown = true;
        send({ type: 'pan-key', down: true });
        return;
      }
      const action = matchShortcut(e);
      if (!action || !forwards(action) || (mode() === 'interact' && !e.metaKey && !e.ctrlKey)) return;
      e.preventDefault();
      e.stopImmediatePropagation();
      if (e.repeat && !runsOnRepeat(action)) return;
      send({ type: 'shortcut', action });
    },
    CAPTURE,
  );
  window.addEventListener(
    'keyup',
    (e) => {
      if (e.code === 'Space') releaseSpace();
    },
    CAPTURE,
  );
  return releaseSpace;
}
