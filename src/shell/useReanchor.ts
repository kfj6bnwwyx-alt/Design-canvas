import type { FrameModel } from '../model/board.ts';
import type { EditPages } from '../model/editPages.ts';
import type { TrackedEdit } from '../model/edits.ts';
import { offerable } from '../model/reanchor.ts';
import { samePage } from '../shared/paths.ts';
import type { ElementSnapshot, InspectorMessage } from '../shared/protocol.ts';
import type { Inspectors } from './bridge.ts';
import { askOwner } from './ownerAsk.ts';
import { reachStore } from './reachStore.ts';
import type { EditsApi } from './useEdits.ts';
import type { FrameStatusApi } from './useFrameStatus.ts';
import { useRequests } from './useRequests.ts';

const ASK_TIMEOUT = 2000;

type Candidates = Extract<InspectorMessage, { type: 'candidates' }>;

/** A likely match, and the screen that has it. */
export interface Match {
  frameId: string;
  el: ElementSnapshot;
}

export interface ReanchorApi {
  /** Ask a screen that lost the edit's element what looks like it; empty when nothing does, or none answers. */
  find: (t: TrackedEdit) => Promise<Match[]>;
  pick: (t: TrackedEdit, match: Match) => void;
  onCandidates: (msg: Candidates) => void;
}

/** Edits whose element can't be found: what might be it, and moving the edit to the one picked. */
export function useReanchor(
  inspectors: Inspectors,
  frames: FrameModel[],
  detached: FrameStatusApi['detached'],
  edits: Pick<EditsApi, 'edits' | 'reanchor' | 'stampReach'>,
  pages?: EditPages,
): ReanchorApi {
  const requests = useRequests<Candidates>('c', ASK_TIMEOUT);

  const find = async (t: TrackedEdit): Promise<Match[]> => {
    const el = t.edit.element;
    const lost = frames.find((f) => detached[f.id]?.has(t.elementId) && el && samePage(f.path, el.page));
    if (!el || !lost) return [];
    const { selector, text, html } = el;
    const answer = await requests.ask((requestId) =>
      inspectors.send(lost.id, { type: 'find-candidates', requestId, selector, text, html }),
    );
    return offerable(edits.edits, t, answer?.elements ?? [], pages).map((found) => ({ frameId: lost.id, el: found }));
  };

  return {
    find,
    pick: (t, { el, frameId }) => {
      const reach = t.edit.componentReach?.reach;
      if (reach) reachStore.choose(el.id, reach);
      edits.reanchor(t.edit.id, el, frameId);
      // How far it goes stays as chosen; the component is the new element's own, if it is certain to have one.
      void askOwner(el).then((o) => {
        if (o?.kind !== 'component') return;
        edits.stampReach(el.id, { name: o.name, file: o.file, line: o.declaredAt, reach: reach ?? 'every' });
      });
    },
    onCandidates: requests.answered,
  };
}
