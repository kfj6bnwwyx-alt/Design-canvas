import { useRef, useState } from 'react';
import type { FrameModel } from '../model/board.ts';
import type { PartReport } from '../shared/partTokens.ts';
import type { InspectorMessage } from '../shared/protocol.ts';
import type { LiveToken } from '../shared/tokens.ts';
import type { Inspectors } from './bridge.ts';
import { without } from './frameSizeParts.ts';
import { NO_PARTS } from './partRows.ts';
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
  /** Whether this screen's page may declare the token: false only where its whole list was read without it. */
  declaredOn: (frame: FrameModel, name: string) => boolean;
  /** Whether this screen's page has been seen to declare the token. */
  has: (frame: FrameModel, name: string) => boolean;
  /** Whether this screen's page has reported its tokens, or been asked and not answered: either way nothing more is to be waited for. */
  reported: (frame: FrameModel) => boolean;
  /** The most tokens any screen's page declared past what a read keeps (`MAX_TOKENS`); 0 when none left any out. */
  omitted: number;
  /** The hosts of stylesheets some screen's page couldn't read (`unreadableSheets.ts`). */
  unreadable: string[];
  /** What each screen's page last said it declares on part of itself, by the screen's id. */
  parts: Record<string, PartReport>;
  /** The screen left the board: what the panel says of the screens' pages leaves it out. */
  forget: (frameId: string) => void;
  /** Changes whenever a page is seen to declare something it hadn't been, so what waited on it looks again. */
  learned: number;
}

/** Asking a screen for its tokens: for the panel's list, and for checking an edit landed. */
export function useTokenReads(
  inspectors: Inspectors,
  frames: FrameModel[],
  /** The selectors of the themes the board has token edits in: read whether or not a screen's page is in that theme. */
  scopes: readonly string[] = [],
): TokenReadsApi {
  const requests = useRequests<TokensRead>('t', READ_TIMEOUT);
  const memory = useRef(new TokenMemory());
  const [learned, setLearned] = useState(0);
  const omittedBy = useRef(new Map<string, number>());
  const [omitted, setOmitted] = useState(0);
  const unreadableBy = useRef(new Map<string, string[]>());
  const [unreadable, setUnreadable] = useState('');
  const [parts, setParts] = useState<Record<string, PartReport>>({});
  const latest = useLatest(frames);
  const latestScopes = useLatest(scopes);
  /** Of all the screens' pages: the most tokens left out, and every host that couldn't be read. */
  const sayWhatIsMissing = () => {
    setOmitted(Math.max(0, ...omittedBy.current.values()));
    setUnreadable([...new Set([...unreadableBy.current.values()].flat())].join('\n'));
  };
  const read = async (frameId: string) => {
    const answer = await requests.ask((requestId) =>
      inspectors.send(frameId, {
        type: 'read-tokens',
        requestId,
        ...(latestScopes.current.length && { scopes: [...latestScopes.current] }),
      }),
    );
    const frame = latest.current.find((f) => f.id === frameId);
    if (!answer) {
      if (frame && memory.current.silent(frame.path)) setLearned((n) => n + 1);
      return null;
    }
    // Taken off the board while it was asked: nothing is kept of it.
    if (!frame) return answer.tokens;
    const names = answer.tokens.map((t) => t.name);
    if (memory.current.note(frame.path, names, !!answer.omitted)) setLearned((n) => n + 1);
    omittedBy.current.set(frameId, answer.omitted ?? 0);
    unreadableBy.current.set(frameId, answer.unreadable ?? []);
    sayWhatIsMissing();
    const { parts: found = NO_PARTS } = answer;
    setParts((known) => ({ ...known, [frameId]: found }));
    return answer.tokens;
  };
  const forget = (frameId: string) => {
    omittedBy.current.delete(frameId);
    unreadableBy.current.delete(frameId);
    sayWhatIsMissing();
    setParts((known) => without(known, frameId));
  };
  return {
    read,
    answered: requests.answered,
    declaredOn: (f, name) => memory.current.declares(f.path, name),
    has: (f, name) => memory.current.has(f.path, name),
    reported: (f) => memory.current.heard(f.path),
    omitted,
    unreadable: unreadable ? unreadable.split('\n') : [],
    parts,
    forget,
    learned,
  };
}
