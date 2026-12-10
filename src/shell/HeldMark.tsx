import { useSyncExternalStore } from 'react';
import { heldScreens } from './heldScreens.ts';
import './HeldMark.css';

export const HELD_TITLE =
  'Looping motion is paused while you’re not using this screen, to save your computer’s work. Content the page changes on a timer still updates. Point at the screen to let it all move, or turn on Motion in every screen in the eye menu.';

/** Two bars, for a screen too narrow on screen for the words (zoomStyle.ts decides which shows). */
function PauseGlyph() {
  return (
    <svg className="device-held-glyph" viewBox="0 0 8 8" width="8" height="8" aria-hidden="true">
      <rect x="1" y="1" width="2" height="6" rx="0.5" fill="currentColor" />
      <rect x="5" y="1" width="2" height="6" rx="0.5" fill="currentColor" />
    </svg>
  );
}

/** On a screen's name bar while something in its page is held still (heldScreens.ts). */
export function HeldMark({ frameId }: { frameId: string }) {
  const held = useSyncExternalStore(heldScreens.subscribe, () => heldScreens.isHeld(frameId));
  if (!held) return null;
  return (
    <span className="device-held" title={HELD_TITLE}>
      <PauseGlyph />
      <span className="device-held-text">Loops paused</span>
    </span>
  );
}
