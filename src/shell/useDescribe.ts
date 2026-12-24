import type { ElementSnapshot, InspectorMessage } from '../shared/protocol.ts';
import type { Inspectors } from './bridge.ts';
import { restingScreens } from './restingScreens.ts';
import { useRequests } from './useRequests.ts';

const DESCRIBE_TIMEOUT = 2000;

export type Described = Extract<InspectorMessage, { type: 'described' }>;

/** An element as an edit has it. */
type Asked = { selector: string; text: string; html: string };

/** Asking a screen what's at a selector right now, and the handler for its replies. */
/**
 * `prefix` starts its questions' ids: each use needs its own, since every one hears every reply.
 */
export function useDescribe(inspectors: Inspectors, prefix = 'd') {
  const requests = useRequests<Described>(prefix, DESCRIBE_TIMEOUT);

  /**
   * Null if there's no such element, or the screen didn't answer. Asked with its text and markup, one whose classes
   * changed since is found again.
   */
  const snapshotOf = async (frameId: string, element: string | Asked): Promise<ElementSnapshot | null> => {
    // A screen at rest has no page to ask: it's woken first, and the question waits for it (restingScreens.ts).
    await restingScreens.whenLive(frameId);
    const { selector, text, html }: Partial<Asked> & { selector: string } =
      typeof element === 'string' ? { selector: element } : element;
    const asked = { selector, ...(html !== undefined && { text, html }) };
    const answer = await requests.ask((requestId) =>
      inspectors.send(frameId, { type: 'describe', requestId, ...asked }),
    );
    return answer?.element ?? null;
  };

  return { snapshotOf, onDescribed: requests.answered };
}
