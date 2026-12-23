import { useMemo } from 'react';
import type { Inspectors } from './bridge.ts';
import type { Pointing } from './pointing.ts';
import { restingScreens } from './restingScreens.ts';
import type { Described } from './useDescribe.ts';
import { useLatest } from './useLatest.ts';
import { useRequests } from './useRequests.ts';

/** A line's end waits this long for a screen to say what's under it, then counts as on the screen itself. */
const POINT_TIMEOUT = 500;

/** Asking a screen what element a line's end is over, and the handler for its replies. */
export function usePointing(inspectors: Inspectors, connected: Record<string, boolean>) {
  const requests = useRequests<Described>('p', POINT_TIMEOUT);
  const latest = useLatest({ inspectors, connected, requests });
  const pointing = useMemo<Pointing>(
    () => ({
      at: async ({ frameId, x, y }) => {
        const now = latest.current;
        // A screen at rest has no page to ask: it's woken, and the question waits for it (restingScreens.ts).
        // Any other with no inspector answers nothing: not worth the wait.
        if (restingScreens.showsSnapshot(frameId)) await restingScreens.whenLive(frameId);
        else if (!now.connected[frameId]) return null;
        const answer = await now.requests.ask((requestId) =>
          now.inspectors.send(frameId, { type: 'describe-at', requestId, x, y }),
        );
        return answer?.element ?? null;
      },
      away: (frameId) => latest.current.inspectors.send(frameId, { type: 'point-away' }),
    }),
    [latest],
  );
  return { pointing, onDescribed: requests.answered };
}
