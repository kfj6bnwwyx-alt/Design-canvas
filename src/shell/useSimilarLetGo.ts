import { useEffect, useState } from 'react';
import type { FrameModel } from '../model/board.ts';
import type { ElementSnapshot, InspectorMessage } from '../shared/protocol.ts';
import type { Inspectors } from './bridge.ts';
import { restingScreens } from './restingScreens.ts';
import type { Selection } from './selection.ts';
import { similarCounts } from './similarCounts.ts';
import { isPicked, type LetGo, letGoOf, onItsPage, outcomeOf } from './similarLetGo.ts';
import { useRequests } from './useRequests.ts';

const ASK_TIMEOUT = 2000;

type Candidates = Extract<InspectorMessage, { type: 'candidates' }>;

export interface SimilarLetGoApi {
  /** What to say, or null. */
  letGo: LetGo | null;
  /** Show similar gave up on the element selected in this screen. Call before the selection goes. */
  gaveUp: (frameId: string) => void;
  /** Ask the screen what is likely the element, and select it if there is only one. */
  again: () => void;
  pick: (el: ElementSnapshot) => void;
  dismiss: () => void;
  onCandidates: (msg: Candidates) => void;
}

/**
 * The line in the panel after Show similar lost its element (similarLetGo.ts). It goes when dismissed, when something is
 * selected (turning Show similar on again if that is what was asked for), or when its screen leaves the board.
 */
export function useSimilarLetGo(
  inspectors: Pick<Inspectors, 'send'>,
  frames: readonly FrameModel[],
  selected: Selection | null,
): SimilarLetGoApi {
  const [letGo, setLetGo] = useState<LetGo | null>(null);
  const requests = useRequests<Candidates>('sg', ASK_TIMEOUT);
  const gone = letGo && !frames.some((f) => f.id === letGo.frameId);

  useEffect(() => {
    if (gone) setLetGo(null);
  }, [gone]);

  // biome-ignore lint/correctness/useExhaustiveDependencies: runs when something is selected
  useEffect(() => {
    if (!selected || !letGo) return;
    setLetGo(null);
    if (selected.kind !== 'element' || !isPicked(letGo, selected)) return;
    similarCounts.start(selected);
    for (const f of frames) inspectors.send(f.id, { type: 'show-similar', ask: similarCounts.ask() });
  }, [selected]);

  const pick = (el: ElementSnapshot) => {
    if (!letGo) return;
    const { frameId, el: was, name } = letGo;
    setLetGo({ frameId, el: was, name, picking: el.selector });
    inspectors.send(frameId, { type: 'select-anchored', selector: el.selector, text: el.text, html: el.html });
  };

  const find = async (asked: LetGo): Promise<ElementSnapshot[] | null> => {
    const frame = frames.find((f) => f.id === asked.frameId);
    if (!frame || !onItsPage(asked, frame.path)) return [];
    await restingScreens.whenLive(asked.frameId);
    const { selector, text, html } = asked.el;
    const answer = await requests.ask((requestId) =>
      inspectors.send(asked.frameId, { type: 'find-candidates', requestId, selector, text, html }),
    );
    return answer?.elements ?? null;
  };

  const again = async () => {
    if (!letGo) return;
    const out = outcomeOf(await find(letGo));
    if ('pick' in out) pick(out.pick);
    // Unless it was dismissed or something was selected while the page was asked.
    else setLetGo((now) => now && { ...now, looked: out.looked });
  };

  return {
    letGo: gone ? null : letGo,
    gaveUp: (frameId) => setLetGo(letGoOf(frameId, selected, similarCounts.subject())),
    again: () => void again(),
    pick,
    dismiss: () => setLetGo(null),
    onCandidates: requests.answered,
  };
}
