// What the board does about each message from a screen's inspector, once it's been checked (screenLinks.ts). A flat
// list on purpose, as the shell's is (shell/inspectorMessages.ts): one place to read the viewer's half of the protocol.

import type { Wheel } from '../shared/input.ts';
import type { ElementSnapshot, InspectorMessage, PinRect } from '../shared/protocol.ts';
import { keyOfScreenAction, type ViewerKey } from './keys.ts';

export interface ScreenHandlers {
  /** A page's inspector is ready, or its page changed without reloading: tell it the mode and the pins. */
  ready: (screen: string) => void;
  /** An element picked in the screen's page. */
  selected: (screen: string, element: ElementSnapshot) => void;
  /** The element already picked there, measured again: nobody picked anything. */
  measured: (screen: string, element: ElementSnapshot) => void;
  deselected: (screen: string) => void;
  /** Whether the pointer is over the screen's page, as its inspector last heard. */
  pointerOver: (screen: string, onPage: boolean) => void;
  /** A click with the Comment tool, in the screen's px, on an element or the page. */
  commentAt: (screen: string, at: { x: number; y: number }, element: ElementSnapshot | null) => void;
  pinRects: (screen: string, rects: Record<string, PinRect | null>) => void;
  /** A wheel over the page, at page client `x`/`y`. */
  wheel: (screen: string, wheel: Wheel, x: number, y: number) => void;
  /** The open screen kept a wheel to scroll in: the board holds still for the rest of the gesture. */
  wheelKept: (screen: string) => void;
  panBy: (dx: number, dy: number) => void;
  panKey: (down: boolean) => void;
  key: (key: ViewerKey) => void;
}

const OPENS_OR_MOVES: ReadonlySet<InspectorMessage['type']> = new Set(['comment-at', 'wheel', 'pan-by']);

/**
 * While a screen is stepped through, a page opens nothing and moves nothing: it's covered, so whatever it says of the
 * pointer is made up or late. Still heard: the screen with the picked element (`pickedIn`) saying which is selected
 * now, as the panel's Parent and Child have it do, and that element measured again.
 */
export function heldWhileStepping(msg: InspectorMessage, screen: string, pickedIn: string | null): boolean {
  if (msg.type === 'selected') return !msg.again && screen !== pickedIn;
  return OPENS_OR_MOVES.has(msg.type);
}

export function handleScreenMessage(screen: string, msg: InspectorMessage, on: ScreenHandlers): void {
  switch (msg.type) {
    case 'ready':
    case 'navigated':
      on.ready(screen);
      break;
    case 'selected':
      if (msg.again) on.measured(screen, msg.element);
      else on.selected(screen, msg.element);
      break;
    case 'deselected':
      on.deselected(screen);
      break;
    case 'pointer-over':
      on.pointerOver(screen, msg.page);
      break;
    case 'comment-at':
      on.commentAt(screen, { x: msg.x, y: msg.y }, msg.element);
      break;
    case 'pin-rects':
      on.pinRects(screen, msg.rects);
      break;
    case 'wheel':
      on.wheel(screen, msg.wheel, msg.x, msg.y);
      break;
    case 'wheel-kept':
      on.wheelKept(screen);
      break;
    case 'pan-by':
      on.panBy(msg.dx, msg.dy);
      break;
    case 'pan-key':
      on.panKey(msg.down);
      break;
    case 'shortcut': {
      const key = keyOfScreenAction(msg.action);
      if (key) on.key(key);
      break;
    }
  }
}

/**
 * A point in a page, in the board's viewport px. The frame's box on screen is already scaled by the zoom, and the page's
 * own px are world px, so a page point is the frame's corner plus the point at the zoom.
 */
export function pagePointOnStage(
  frame: { left: number; top: number },
  stage: { left: number; top: number },
  point: { x: number; y: number },
  zoom: number,
): { x: number; y: number } {
  return { x: frame.left - stage.left + point.x * zoom, y: frame.top - stage.top + point.y * zoom };
}
