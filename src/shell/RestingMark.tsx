import { useSyncExternalStore } from 'react';
import { restingScreens } from './restingScreens.ts';
import './HeldMark.css';

/** What the mark is called, for someone who can't see its picture. */
export const RESTING_NAME = 'Resting';

const RESTING_TITLE =
  'This screen is showing its last-seen snapshot instead of a live page, to save your computer’s work, because you haven’t used it for a while. Point at it or select it and the live page comes back. Turn on Keep every screen live in the eye menu to stop this.';

/** A crescent, as for sleep: it says so without words, so it fits beside any name. */
function MoonGlyph() {
  return (
    <svg className="device-held-glyph" viewBox="0 0 10 10" width="10" height="10" aria-hidden="true">
      <path d="M6.5 1.2A4 4 0 1 0 8.8 6.6 3.4 3.4 0 0 1 6.5 1.2Z" fill="currentColor" />
    </svg>
  );
}

/** On a screen's name bar while the screen is resting (restingScreens.ts). It goes as the live page comes back. */
export function RestingMark({ frameId }: { frameId: string }) {
  const resting = useSyncExternalStore(restingScreens.subscribe, () => restingScreens.isResting(frameId));
  if (!resting) return null;
  return (
    // The same bar as the paused mark, which the name bar drops at the same width.
    <span
      className="device-held device-resting"
      role="img"
      aria-label={RESTING_NAME}
      title={`${RESTING_NAME}. ${RESTING_TITLE}`}
    >
      <MoonGlyph />
    </span>
  );
}
