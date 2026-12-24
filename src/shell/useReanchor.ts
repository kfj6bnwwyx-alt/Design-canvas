import { samePage } from '../shared/paths.ts';
import type { ElementSnapshot, InspectorMessage } from '../shared/protocol.ts';
import type { FrameModel } from './board.ts';
import type { Inspectors } from './bridge.ts';
import type { EditPages } from './editPages.ts';
import type { TrackedEdit } from './edits.ts';
import { offerable } from './reanchor.ts';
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
  edits: Pick<EditsApi, 'edits' | 'reanchor'>,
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
    pick: (t, match) => edits.reanchor(t.edit.id, match.el, match.frameId),
    onCandidates: requests.answered,
  };
}
