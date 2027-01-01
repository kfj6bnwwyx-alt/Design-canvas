import { useEffect, useRef, useState } from 'react';
import {
  type AskRequest,
  type ClaudeState,
  isOpenTurn,
  NO_CLAUDE,
  parseClaudeState,
  type Turn,
} from '../shared/claude.ts';
import type { QuestionAnswer } from '../shared/question.ts';
import { acting } from './pageKey.ts';
import { retryLoad } from './retryLoad.ts';
import { chosenRun } from './runChoiceStore.ts';
import { useServerEvent } from './serverEvents.ts';
import { useLatest } from './useLatest.ts';

const API = '/__canvas/api/claude';

const LOAD_FAILED = "Couldn't load the conversation so far. Trying again.";

async function post(path: string, body?: unknown, send: typeof acting = acting): Promise<unknown> {
  const res = await send(`${API}${path}`, {
    method: 'POST',
    headers: { 'content-type': 'application/json' },
    body: JSON.stringify(body ?? {}),
  });
  const data = (await res.json().catch(() => null)) as { error?: string } | null;
  if (!res.ok) throw new Error(data?.error ?? `${res.status}`);
  return data;
}

/** What only makes a run do less needs no key of this page's, and waits for none (server/routes/keyless.ts). */
const atOnce: typeof acting = (url, init) => fetch(url, init);

interface Handlers {
  /** Claude needs a yes or no. */
  onApproval: () => void;
  /** A run ended, however it ended. */
  onFinished: (turn: Turn) => void;
}

export interface ClaudeRunsApi extends ClaudeState {
  /** The server has said how things stand: until then `unavailable` only says it's connecting. */
  heard: boolean;
  error: string | null;
  /** The last thing tried that didn't work, another object each time it is said, in the same words or not. */
  errorSaid: { text: string } | null;
  working: boolean;
  /** Whether the request reached the server; if not, the panel says why. */
  ask: (request: AskRequest) => Promise<boolean>;
  /** Tried, and it didn't work: says so in the panel. */
  report: (err: Error) => void;
  /** `forRun`: also for what the request offered (the same kind of change in the same folder, or every command), until this run ends. */
  approve: (id: string, allow: boolean, forRun?: boolean) => Promise<unknown>;
  /** The person's answers to what a run asked, one for each question. */
  answer: (id: string, answers: QuestionAnswer[]) => Promise<unknown>;
  /** One turn, or everything with no id. */
  stop: (id?: string) => Promise<unknown>;
  /** Change what a waiting request says. Whether that was in time; if not, the panel says why. */
  reword: (id: string, prompt: string) => Promise<boolean>;
  /** Take a waiting request off the queue; one that has started goes on. */
  unqueue: (id: string) => Promise<unknown>;
  clear: () => Promise<unknown>;
  /** Switch agents, for what's asked from here on. */
  choose: (id: string) => Promise<unknown>;
}

/** Claude working from the board, as the server has it: current on load, then live. */
export function useClaude(handlers: Handlers): ClaudeRunsApi {
  const [state, setState] = useState<ClaudeState>(NO_CLAUDE);
  const [errorSaid, setSaid] = useState<{ text: string } | null>(null);
  const setError = (text: string | null) => setSaid(text === null ? null : { text });
  const [loadFailed, setLoadFailed] = useState(false);
  const got = useRef(false);
  const [heard, setHeard] = useState(false);
  const latest = useLatest(handlers);
  const seen = useRef<{ approvals: number; open: Set<string> }>({ approvals: 0, open: new Set() });

  const take = (next: ClaudeState) => {
    if (next.approvals.length > seen.current.approvals) latest.current.onApproval();
    for (const t of next.turns) if (!isOpenTurn(t) && seen.current.open.has(t.id)) latest.current.onFinished(t);
    seen.current = { approvals: next.approvals.length, open: new Set(next.turns.filter(isOpenTurn).map((t) => t.id)) };
    got.current = true;
    setHeard(true);
    setLoadFailed(false);
    setState(next);
  };
  const takeLatest = useLatest(take);

  useEffect(
    () =>
      retryLoad(
        async () => {
          // The stream may have brought the state already.
          if (got.current) return true;
          const res = await acting(API);
          if (!res.ok) return false;
          const state = parseClaudeState(await res.json());
          // An event that came while this was on its way is newer than what this carries.
          if (!got.current) takeLatest.current(state);
          return true;
        },
        () => setLoadFailed(!got.current),
      ),
    [takeLatest],
  );
  useServerEvent('claude', (data) => take(parseClaudeState(data)));

  /** Whether the request reached the server; if not, the panel says why. */
  const ask = async (request: AskRequest): Promise<boolean> => {
    setError(null);
    try {
      await post('/ask', { ...request, ...chosenRun() });
      return true;
    } catch (err) {
      setError((err as Error).message);
      return false;
    }
  };

  /** Tried, and it didn't work: says so in the panel. */
  const report = (err: Error) => setError(err.message);

  return {
    ...state,
    heard,
    error: errorSaid?.text ?? (loadFailed ? LOAD_FAILED : null),
    errorSaid,
    working: state.turns.some(isOpenTurn),
    ask,
    report,
    answer: (id: string, answers: QuestionAnswer[]) => post('/answer', { id, answers }).catch(report),
    approve: (id: string, allow: boolean, forRun?: boolean) => {
      // Skipping a question has the run choose for itself, so it is this page's to do as a yes is.
      const acts = allow || state.approvals.some((a) => a.id === id && a.questions);
      const said = acts ? post('/approve', { id, allow, ...(forRun && { forRun }) }) : post('/refuse', { id }, atOnce);
      return said.catch(report);
    },
    stop: (id?: string) => post('/stop', id === undefined ? {} : { id }, atOnce).catch(report),
    reword: (id: string, prompt: string) => {
      setError(null);
      return post('/queue/edit', { id, prompt }).then(
        () => true,
        (err: Error) => {
          report(err);
          return false;
        },
      );
    },
    unqueue: (id: string) => {
      setError(null);
      return post('/queue/remove', { id }).catch(report);
    },
    clear: () => post('/clear').catch(report),
    choose: (id: string) => {
      setError(null);
      return post('/agent', { id }).catch(report);
    },
  };
}
