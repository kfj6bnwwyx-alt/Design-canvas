// Questions to screens about what Show similar has in them (`read-matches`), and their answers. One for the page.

import type { MatchRef } from '../shared/makeComponent.ts';
import type { InspectorMessage } from '../shared/protocol.ts';
import type { Inspectors } from './bridge.ts';
import { PageAnswers } from './pageAnswers.ts';

export type MatchesRead = Extract<InspectorMessage, { type: 'matches-read' }>;

export const matchReads = new PageAnswers<MatchesRead>('m');

/** What a screen has now, or with `again` those same ones; null where it doesn't answer. */
export const askMatches = (
  inspectors: Pick<Inspectors, 'send'>,
  frameId: string,
  again?: MatchRef[],
): Promise<MatchesRead | null> =>
  matchReads.ask((requestId) => inspectors.send(frameId, { type: 'read-matches', requestId, ...(again && { again }) }));
