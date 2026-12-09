import { useSyncExternalStore } from 'react';
import { heldScreens } from './heldScreens.ts';
import './HeldMark.css';

export const HELD_TITLE =
  'Looping motion is paused while you’re not using this screen, to save your computer’s work. Content the page changes on a timer still updates. Point at the screen to let it all move, or turn on Motion in every screen in the eye menu.';

/** On a screen's name bar while something in its page is held still (heldScreens.ts). */
export function HeldMark({ frameId }: { frameId: string }) {
  const held = useSyncExternalStore(heldScreens.subscribe, () => heldScreens.isHeld(frameId));
  if (!held) return null;
  return (
    <span className="device-held" title={HELD_TITLE}>
      Loops paused
    </span>
  );
}
