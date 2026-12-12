import { useEffect, useRef, useState } from 'react';
import {
  type AskRequest,
  type ClaudeState,
  isOpenTurn,
  NO_CLAUDE,
  parseClaudeState,
  type Turn,
} from '../shared/claude.ts';
import { useServerEvent } from './serverEvents.ts';
import { useLatest } from './useLatest.ts';

const API = '/__canvas/api/claude';

async function post(path: string, body?: unknown): Promise<unknown> {
  const res = await fetch(`${API}${path}`, {
    method: 'POST',
    headers: { 'content-type': 'application/json' },
    body: JSON.stringify(body ?? {}),
  });
  const data = (await res.json().catch(() => null)) as { error?: string } | null;
  if (!res.ok) throw new Error(data?.error ?? `${res.status}`);
  return data;
}

interface Handlers {
  /** Claude needs a yes or no. */
  onApproval: () => void;
  /** A run ended, however it ended. */
  onFinished: (turn: Turn) => void;
}

export interface ClaudeRunsApi extends ClaudeState {
  error: string | null;
  working: boolean;
  /** Whether the request reached the server; if not, the panel says why. */
  ask: (request: AskRequest) => Promise<boolean>;
  /** Tried, and it didn't work: says so in the panel. */
  report: (err: Error) => void;
  /** `forRun`: also for what the request offered (the same kind of change in the same folder, or every command), until this run ends. */
  approve: (id: string, allow: boolean, forRun?: boolean) => Promise<unknown>;
  stop: () => Promise<unknown>;
  clear: () => Promise<unknown>;
  /** Switch agents, for what's asked from here on. */
  choose: (id: string) => Promise<unknown>;
}

/** Claude working from the board, as the server has it: current on load, then live. */
export function useClaude(handlers: Handlers): ClaudeRunsApi {
  const [state, setState] = useState<ClaudeState>(NO_CLAUDE);
  const [error, setError] = useState<string | null>(null);
  const latest = useLatest(handlers);
  const seen = useRef<{ approvals: number; open: Set<string> }>({ approvals: 0, open: new Set() });

  const take = (next: ClaudeState) => {
    if (next.approvals.length > seen.current.approvals) latest.current.onApproval();
    for (const t of next.turns) if (!isOpenTurn(t) && seen.current.open.has(t.id)) latest.current.onFinished(t);
    seen.current = { approvals: next.approvals.length, open: new Set(next.turns.filter(isOpenTurn).map((t) => t.id)) };
    setState(next);
  };
  const takeLatest = useLatest(take);

  useEffect(() => {
    fetch(API)
      .then((r) => r.json())
      .then((data: unknown) => takeLatest.current(parseClaudeState(data)))
      .catch(() => {});
  }, [takeLatest]);
  useServerEvent('claude', (data) => take(parseClaudeState(data)));

  /** Whether the request reached the server; if not, the panel says why. */
  const ask = async (request: AskRequest): Promise<boolean> => {
    setError(null);
    try {
      await post('/ask', request);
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
    error,
    working: state.turns.some(isOpenTurn),
    ask,
    report,
    approve: (id: string, allow: boolean, forRun?: boolean) =>
      post('/approve', { id, allow, ...(forRun && { forRun }) }).catch(report),
    stop: () => post('/stop').catch(report),
    clear: () => post('/clear').catch(report),
    choose: (id: string) => {
      setError(null);
      return post('/agent', { id }).catch(report);
    },
  };
}
