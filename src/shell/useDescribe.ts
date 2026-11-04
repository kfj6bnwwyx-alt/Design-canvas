import type { ElementSnapshot, InspectorMessage } from '../shared/protocol.ts';
import type { Inspectors } from './bridge.ts';
import { useRequests } from './useRequests.ts';

const DESCRIBE_TIMEOUT = 2000;

export type Described = Extract<InspectorMessage, { type: 'described' }>;

/** Asking a screen what's at a selector right now, and the handler for its replies. */
export function useDescribe(inspectors: Inspectors) {
  const requests = useRequests<Described>('d', DESCRIBE_TIMEOUT);

  /** Null if there's no such element, or the screen didn't answer. */
  const snapshotOf = async (frameId: string, selector: string): Promise<ElementSnapshot | null> => {
    const answer = await requests.ask((requestId) =>
      inspectors.send(frameId, { type: 'describe', requestId, selector }),
    );
    return answer?.element ?? null;
  };

  return { snapshotOf, onDescribed: requests.answered };
}
