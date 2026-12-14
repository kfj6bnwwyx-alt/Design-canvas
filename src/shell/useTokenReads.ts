import type { InspectorMessage } from '../shared/protocol.ts';
import type { LiveToken } from '../shared/tokens.ts';
import type { Inspectors } from './bridge.ts';
import { useRequests } from './useRequests.ts';

type TokensRead = Extract<InspectorMessage, { type: 'tokens-read' }>;

/** A screen that doesn't answer in this long (it was reloading) is taken as having no answer. */
const READ_TIMEOUT = 1500;

export interface TokenReadsApi {
  /** The tokens a screen's page declares, with what it computes them to; null when the screen doesn't answer. */
  read: (frameId: string) => Promise<LiveToken[] | null>;
  /** Hand on a screen's `tokens-read` reply. */
  answered: (msg: TokensRead) => void;
}

/** Asking a screen for its tokens: for the panel's list, and for checking an edit landed. */
export function useTokenReads(inspectors: Inspectors): TokenReadsApi {
  const requests = useRequests<TokensRead>('t', READ_TIMEOUT);
  const read = async (frameId: string) => {
    const answer = await requests.ask((requestId) => inspectors.send(frameId, { type: 'read-tokens', requestId }));
    return answer ? answer.tokens : null;
  };
  return { read, answered: requests.answered };
}
