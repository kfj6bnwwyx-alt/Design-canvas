import type { FrameModel } from '../model/board.ts';
import type { EditPages } from '../model/editPages.ts';
import { type Sibling, siblingsToAsk, withAlsoOn, withRoute } from '../model/routeReach.ts';
import type { Edit } from '../shared/edit.ts';
import type { InspectorMessage } from '../shared/protocol.ts';
import type { Inspectors } from './bridge.ts';
import { useRequests } from './useRequests.ts';

/** How long a screen has to say whether it has the element: one that doesn't answer isn't named. */
const ASK_TIMEOUT = 600;

type Measured = Extract<InspectorMessage, { type: 'measured' }>;

export interface RouteReachApi {
  /**
   * The edits with their param route, and the other addresses on the board their elements are on. The screens are asked,
   * so it is a promise; with no edit on a route shown at another address there is nothing to ask, and it isn't.
   */
  told: (edits: Edit[], groupOf: (id: string) => string) => Edit[] | Promise<Edit[]>;
  answered: (msg: Measured) => void;
}

export function useRouteReach(
  inspectors: Inspectors,
  frames: readonly FrameModel[],
  connected: Record<string, boolean>,
  pages: EditPages,
): RouteReachApi {
  const requests = useRequests<Measured>('r', ASK_TIMEOUT);

  const has = async (e: Edit, { frameId, page }: Sibling): Promise<string[]> => {
    if (!e.element) return [];
    const { selector, text, html } = e.element;
    const answer = await requests.ask((requestId) =>
      inspectors.send(frameId, { type: 'measure', requestId, selector, text, html, sibling: true, want: {} }),
    );
    return answer?.found ? [page] : [];
  };

  return {
    told: (edits, groupOf) => {
      const named = withRoute(edits, pages);
      const ask = named.map((e) => siblingsToAsk(e, groupOf(e.id), frames, connected, pages));
      if (ask.every((siblings) => !siblings.length)) return named;
      return Promise.all(
        named.map(async (e, i) => withAlsoOn(e, (await Promise.all(ask[i].map((s) => has(e, s)))).flat())),
      );
    },
    answered: requests.answered,
  };
}
