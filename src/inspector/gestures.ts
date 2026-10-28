import { keyBelongsToTarget, matchShortcut, normalizeWheel } from '../shared/input.ts';
import type { InspectMode, InspectorMessage } from '../shared/protocol.ts';

/**
 * Canvas navigation belongs to the shell even with the pointer or focus in the
 * page: wheel (pan and pinch zoom), middle-drag, Space and the canvas
 * shortcuts are forwarded. In Interact mode the page keeps plain scrolling and
 * plain keys; only zoom and ⌘ shortcuts are forwarded.
 *
 * Install before the picker: its Inspect-mode blocker would otherwise swallow
 * middle-button presses.
 */
export function forwardCanvasGestures(send: (msg: InspectorMessage) => void, mode: () => InspectMode): void {
  let middle: { x: number; y: number } | null = null;
  const capture = true;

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
    capture,
  );
  window.addEventListener(
    'pointermove',
    (e) => {
      if (!middle) return;
      // Screen deltas: page client coords shift as the canvas pans under the pointer.
      send({ type: 'pan-by', dx: e.screenX - middle.x, dy: e.screenY - middle.y });
      middle = { x: e.screenX, y: e.screenY };
    },
    capture,
  );
  window.addEventListener(
    'pointerup',
    (e) => {
      if (e.button === 1) middle = null;
    },
    capture,
  );
  window.addEventListener(
    'auxclick',
    (e) => {
      if (e.button === 1) e.preventDefault();
    },
    capture,
  );

  window.addEventListener(
    'wheel',
    (e) => {
      const wheel = normalizeWheel(e);
      if (mode() === 'interact' && !wheel.zoom) return;
      e.preventDefault();
      send({ type: 'wheel', wheel, x: e.clientX, y: e.clientY });
    },
    { passive: false, capture },
  );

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
        send({ type: 'pan-key', down: true });
        return;
      }
      const action = matchShortcut(e);
      if (!action || (mode() === 'interact' && !e.metaKey && !e.ctrlKey)) return;
      e.preventDefault();
      e.stopImmediatePropagation();
      send({ type: 'shortcut', action });
    },
    capture,
  );
  window.addEventListener(
    'keyup',
    (e) => {
      if (e.code === 'Space') send({ type: 'pan-key', down: false });
    },
    capture,
  );
}
