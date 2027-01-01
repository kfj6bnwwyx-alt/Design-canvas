import { useCallback, useState, useSyncExternalStore } from 'react';
import { type FrameModel, frameLabel } from '../model/board.ts';
import type { FrameEvents } from './FrameView.tsx';
import { frameHearing } from './frameHearing.ts';
import { type FrameOrigins, frameUrl } from './frameOrigins.ts';
import { heldScreens } from './heldScreens.ts';
import { nudgeStyle, nudges } from './nudges.ts';
import { screenTabIndex } from './screenTabStop.ts';

const PAGE_SANDBOX =
  'allow-scripts allow-same-origin allow-forms allow-modals allow-popups allow-popups-to-escape-sandbox allow-downloads allow-pointer-lock';

interface LiveFrameProps {
  frame: FrameModel;
  connected: boolean;
  tabStop: boolean;
  origins: FrameOrigins;
  events: FrameEvents;
}

/**
 * A screen's live page. It is there while the screen is, and not while the screen rests (restingScreens.ts), so a
 * resting screen costs the board no page: the one that comes back loads the screen's page as it is now.
 */
export function LiveFrame({ frame, connected, tabStop, origins, events }: LiveFrameProps) {
  // The page navigates itself (links, history); later path changes come from
  // the shell replacing the location, so src stays what it was at mount.
  const [src] = useState(frameUrl(origins, frame.path));
  const ref = useCallback((el: HTMLIFrameElement | null) => events.register(frame.id, el), [frame.id, events]);
  // Its page's window made taller than the screen for a moment, to see whether the page sizes itself to it (screenWatch.ts).
  const nudge = useSyncExternalStore(nudges.subscribe, () => nudges.get(frame.id));
  const through = useSyncExternalStore(frameHearing.subscribe, () => frameHearing.isLetThrough(frame.id));
  return (
    <iframe
      ref={ref}
      src={src}
      title={`${frameLabel(frame)} ${frame.path}`}
      // The page runs as itself on its own origin, but can't take the canvas with it by navigating the top window.
      sandbox={PAGE_SANDBOX}
      tabIndex={screenTabIndex(tabStop)}
      // Until its inspector answers, nothing in the page can hand the wheel back: the board takes the pointer, unless
      // the person said to use it anyway (DeafMark.tsx).
      className={connected || through ? undefined : 'is-unheard'}
      style={nudgeStyle(nudge)}
      onLoad={() => {
        // Whatever loaded, it holds nothing yet; a page with the inspector says so when it does.
        heldScreens.set(frame.id, false);
        // And it must answer, or the board takes the pointer from it (frameHearing.ts).
        frameHearing.loaded(frame.id);
        events.onLoad(frame.id);
      }}
    />
  );
}
