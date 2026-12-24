import { type Action, keyBelongsToTarget, matchShortcut, PAGE_ACTIONS, runsOnRepeat } from '../shared/input.ts';
import type { InspectMode, InspectorMessage } from '../shared/protocol.ts';
import { shieldUntilChosen } from './embedShield.ts';
import { hearEscape } from './escapeKey.ts';
import { FrameReplay } from './frameReplay.ts';
import { closePageMenus } from './pageMenu.ts';
import { PageWheel, type WheelFocus } from './wheel.ts';

type Send = (msg: InspectorMessage) => void;

const CAPTURE = true;

/**
 * Canvas navigation belongs to the shell even with the pointer or focus in the
 * page: wheel (pan and pinch zoom), middle-drag, Space and the canvas
 * shortcuts are forwarded. In Interact mode the page keeps plain keys; only
 * ⌘ shortcuts are forwarded. A plain wheel scrolls in the page only once the
 * screen is focused (src/inspector/wheel.ts); the board says when, and till
 * then the page's own frames take no pointer (embedShield.ts).
 *
 * Install before the picker: its Inspect-mode blocker would otherwise swallow
 * middle-button presses. Returns what the board tells the screen about the wheel.
 */
export function forwardCanvasGestures(
  send: Send,
  mode: () => InspectMode,
  /** The shortcuts this board has; the rest are left to the page. */
  forwards: (action: Action) => boolean = () => true,
  /** A real wheel was turned over the page. */
  turned?: () => void,
): WheelFocus {
  const endDrag = forwardMiddleDrag(send);
  // Unchosen until the board says otherwise (`set-focus`).
  const wheel = new PageWheel(send, false, { turned });
  wheel.install();
  const releaseSpace = forwardKeys(send, mode, forwards);
  // Esc in a page clicked into in Interact: the board's keys are the page's then (escapeKey.ts).
  hearEscape(send, mode);
  // Ends every gesture in flight: the window lost focus, or the tab was hidden. A key released after focus left the page never sends keyup here.
  const endGestures = () => {
    endDrag();
    releaseSpace();
  };
  window.addEventListener('blur', endGestures);
  document.addEventListener('visibilitychange', () => {
    if (document.hidden) endGestures();
  });
  // The press that chooses the screen lands on the page, not on a frame of its own under the pointer: pass it on there.
  const replay = new FrameReplay(
    document,
    () => mode() === 'interact',
    undefined,
    (at) => sayClickAgain(send, at),
  );
  window.addEventListener('pointerdown', (e) => e.isTrusted && replay.noted(e), CAPTURE);
  return shieldUntilChosen(wheel, undefined, replay);
}

/**
 * The board shows a line at `at` saying the click didn't reach the frame there. The next click into the frame is heard
 * only as the focus leaving this window for it, so that takes the line away.
 */
function sayClickAgain(send: Send, at: { x: number; y: number }): void {
  send({ type: 'click-again', at });
  window.addEventListener('blur', () => send({ type: 'click-again', at: null }), { once: true });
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
      if (e.button !== 1 || !e.isTrusted) return;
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
      if (
        !action ||
        PAGE_ACTIONS.has(action) ||
        !forwards(action) ||
        (mode() === 'interact' && !e.metaKey && !e.ctrlKey)
      )
        return;
      e.preventDefault();
      e.stopImmediatePropagation();
      if (e.repeat && !runsOnRepeat(action)) return;
      closePageMenus(document, mode());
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
