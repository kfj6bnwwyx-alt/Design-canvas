import { useSyncExternalStore } from 'react';
import { heldScreens } from './heldScreens.ts';
import './HeldMark.css';

export const HELD_TITLE =
  'Looping motion is paused while you’re not using this screen, to save your computer’s work. Content the page changes on a timer still updates. Point at the screen to let it all move, or turn on Motion in every screen in the eye menu.';

/** What the mark is called, for someone who can't see its two bars. */
export const HELD_NAME = 'Loops paused';

/** Two bars, as on a player: the mark says it without words, so it fits beside any name. */
function PauseGlyph() {
  return (
    <svg className="device-held-glyph" viewBox="0 0 10 10" width="10" height="10" aria-hidden="true">
      <rect x="1.5" y="1" width="2.5" height="8" rx="0.75" fill="currentColor" />
      <rect x="6" y="1" width="2.5" height="8" rx="0.75" fill="currentColor" />
    </svg>
  );
}

/** On a screen's name bar while something in its page is held still (heldScreens.ts). */
export function HeldMark({ frameId }: { frameId: string }) {
  const held = useSyncExternalStore(heldScreens.subscribe, () => heldScreens.isHeld(frameId));
  if (!held) return null;
  return (
    <span className="device-held" role="img" aria-label={HELD_NAME} title={`${HELD_NAME}. ${HELD_TITLE}`}>
      <PauseGlyph />
    </span>
  );
}
