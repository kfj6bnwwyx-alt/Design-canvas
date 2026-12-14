import { useRef, useState } from 'react';
import type { InspectorMessage } from '../shared/protocol.ts';
import type { LiveToken } from '../shared/tokens.ts';
import type { FrameModel } from './board.ts';
import type { Inspectors } from './bridge.ts';
import { TokenMemory } from './tokenMemory.ts';
import { useLatest } from './useLatest.ts';
import { useRequests } from './useRequests.ts';

type TokensRead = Extract<InspectorMessage, { type: 'tokens-read' }>;

/** A screen that doesn't answer in this long (it was reloading) is taken as having no answer. */
const READ_TIMEOUT = 1500;

export interface TokenReadsApi {
  /** The tokens a screen's page declares, with what it computes them to; null when the screen doesn't answer. */
  read: (frameId: string) => Promise<LiveToken[] | null>;
  /** Hand on a screen's `tokens-read` reply. */
  answered: (msg: TokensRead) => void;
  /** Whether this screen's page has been seen to declare the token. */
  has: (frame: FrameModel, name: string) => boolean;
  /** Whether this screen's page has reported its tokens, or been asked and not answered: either way nothing more is to be waited for. */
  reported: (frame: FrameModel) => boolean;
  /** Changes whenever a page is seen to declare something it hadn't been, so what waited on it looks again. */
  learned: number;
}

/** Asking a screen for its tokens: for the panel's list, and for checking an edit landed. */
export function useTokenReads(inspectors: Inspectors, frames: FrameModel[]): TokenReadsApi {
  const requests = useRequests<TokensRead>('t', READ_TIMEOUT);
  const memory = useRef(new TokenMemory());
  const [learned, setLearned] = useState(0);
  const latest = useLatest(frames);
  const read = async (frameId: string) => {
    const answer = await requests.ask((requestId) => inspectors.send(frameId, { type: 'read-tokens', requestId }));
    const frame = latest.current.find((f) => f.id === frameId);
    if (!answer) {
      if (frame && memory.current.silent(frame.path)) setLearned((n) => n + 1);
      return null;
    }
    if (
      frame &&
      memory.current.note(
        frame.path,
        answer.tokens.map((t) => t.name),
      )
    )
      setLearned((n) => n + 1);
    return answer.tokens;
  };
  return {
    read,
    answered: requests.answered,
    has: (f, name) => memory.current.has(f.path, name),
    reported: (f) => memory.current.heard(f.path),
    learned,
  };
}
