import { useSyncExternalStore } from 'react';
import { CLICK_AGAIN_TEXT, clickAgain } from './clickAgain.ts';
import './ClickAgain.css';

/**
 * On a screen, where a frame from another site was clicked: why nothing happened there. The live region is always in the
 * page, so that the line is read out when it comes.
 */
export function ClickAgain({ frameId }: { frameId: string }) {
  const at = useSyncExternalStore(clickAgain.subscribe, () => clickAgain.at(frameId));
  return (
    <div aria-live="polite">
      {at && (
        <span className="device-click-again" style={{ left: at.x, top: at.y }}>
          {CLICK_AGAIN_TEXT}
        </span>
      )}
    </div>
  );
}
