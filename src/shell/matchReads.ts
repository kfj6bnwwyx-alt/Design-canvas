// Questions to screens about what Show similar has in them (`read-matches`), and their answers. One for the page.

import type { MatchRef } from '../shared/makeComponent.ts';
import type { InspectorMessage } from '../shared/protocol.ts';
import type { Inspectors } from './bridge.ts';
import { PageAnswers } from './pageAnswers.ts';
import { restingScreens } from './restingScreens.ts';

export type MatchesRead = Extract<InspectorMessage, { type: 'matches-read' }>;

/** How long a page has to measure its places, in ms: many big ones take a slow machine well over a second. */
const MEASURE_WITHIN = 5000;

export const matchReads = new PageAnswers<MatchesRead>('m');

/** What a screen has now, or with `again` those same ones; null where it doesn't answer. One at rest is woken first. */
export const askMatches = async (
  inspectors: Pick<Inspectors, 'send'>,
  frameId: string,
  again?: MatchRef[],
): Promise<MatchesRead | null> => {
  await restingScreens.whenLive(frameId);
  return matchReads.ask(
    (requestId) => inspectors.send(frameId, { type: 'read-matches', requestId, ...(again && { again }) }),
    again && MEASURE_WITHIN,
  );
};
