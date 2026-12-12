import type { ElementSnapshot, InspectorMessage } from '../shared/protocol.ts';
import type { Inspectors } from './bridge.ts';
import { restingScreens } from './restingScreens.ts';
import { useRequests } from './useRequests.ts';

const DESCRIBE_TIMEOUT = 2000;

export type Described = Extract<InspectorMessage, { type: 'described' }>;

/** Asking a screen what's at a selector right now, and the handler for its replies. */
/**
 * `prefix` starts its questions' ids: each use needs its own, since every one hears every reply.
 */
export function useDescribe(inspectors: Inspectors, prefix = 'd') {
  const requests = useRequests<Described>(prefix, DESCRIBE_TIMEOUT);

  /** Null if there's no such element, or the screen didn't answer. */
  const snapshotOf = async (frameId: string, selector: string): Promise<ElementSnapshot | null> => {
    // A screen at rest has no page to ask: it's woken first, and the question waits for it (restingScreens.ts).
    await restingScreens.whenLive(frameId);
    const answer = await requests.ask((requestId) =>
      inspectors.send(frameId, { type: 'describe', requestId, selector }),
    );
    return answer?.element ?? null;
  };

  return { snapshotOf, onDescribed: requests.answered };
}
