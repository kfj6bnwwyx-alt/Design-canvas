import { useCallback, useEffect, useRef, useState } from 'react';
import { type CommentAnchor, parseThread, type Thread } from '../shared/comment.ts';
import type { CommentsLoad } from './commentsList.ts';
import { useServerEvent } from './serverEvents.ts';

const API = '/__canvas/api/comments';
/** How long a failed first load waits before it quietly tries again. */
const RETRY_MS = 5000;

const threadsOf = (list: unknown): Thread[] =>
  Array.isArray(list) ? list.map(parseThread).filter((t): t is Thread => !!t) : [];

interface Listing {
  threads: Thread[];
  /** The store's revision: a list older than the one shown is dropped. */
  rev: number;
}

const listingOf = (data: unknown): Listing | null => {
  const d = data as { threads?: unknown; rev?: unknown } | null;
  return d && typeof d.rev === 'number' ? { threads: threadsOf(d.threads), rev: d.rev } : null;
};

async function post(path: string, body: unknown): Promise<{ listing: Listing | null; thread: Thread | null }> {
  const res = await fetch(API + path, {
    method: 'POST',
    headers: { 'content-type': 'application/json' },
    body: JSON.stringify(body),
  });
  const data = (await res.json().catch(() => null)) as { thread?: unknown; error?: string } | null;
  if (!res.ok) throw new Error(data?.error ?? `${res.status}`);
  return { listing: listingOf(data), thread: parseThread(data?.thread) };
}

export interface CommentsApi {
  threads: Thread[];
  /** Whether the first list has arrived, and a way to ask for it again. */
  load: CommentsLoad;
  reload: () => void;
  create: (anchor: CommentAnchor, body: string, breakpoint?: string) => Promise<Thread | null>;
  reply: (id: string, body: string) => Promise<Thread | null>;
  resolve: (id: string, resolved: boolean) => Promise<Thread | null>;
  move: (id: string, anchor: CommentAnchor, breakpoint?: string) => Promise<Thread | null>;
  remove: (id: string) => Promise<Thread | null>;
  /** Hand a thread to Claude, or take it back. */
  ask: (id: string, asking: boolean) => Promise<Thread | null>;
}

/**
 * Comment threads as the server holds them (`.canvas/comments.json`), kept in
 * step through the event stream. Lists arrive from responses and events on
 * different connections, so each carries a revision and only newer ones count.
 */
export function useComments(): CommentsApi {
  const [threads, setThreads] = useState<Thread[]>([]);
  const [load, setLoad] = useState<CommentsLoad>('loading');
  const [attempt, setAttempt] = useState(0);
  const rev = useRef(-1);
  const take = useCallback((listing: Listing | null) => {
    if (!listing) return;
    setLoad('ready');
    if (listing.rev <= rev.current) return;
    rev.current = listing.rev;
    setThreads(listing.threads);
  }, []);

  // `attempt` makes a failed first load run again: on a timer, or from the panel's button.
  // biome-ignore lint/correctness/useExhaustiveDependencies: attempt is the trigger
  useEffect(() => {
    let retry: ReturnType<typeof setTimeout> | undefined;
    const failed = () => {
      setLoad((l) => (l === 'ready' ? l : 'failed'));
      retry = setTimeout(() => setAttempt((n) => n + 1), RETRY_MS);
    };
    fetch(API)
      .then((r) => (r.ok ? r.json() : Promise.reject(new Error(`${r.status}`))))
      .then((data: unknown) => {
        const listing = listingOf(data);
        if (listing) take(listing);
        else failed();
      })
      .catch(failed);
    return () => clearTimeout(retry);
  }, [take, attempt]);
  const reload = useCallback(() => setAttempt((n) => n + 1), []);

  useServerEvent('comments', (data) => take(listingOf(data)));

  const run = useCallback(
    async (path: string, body: unknown) => {
      const result = await post(path, body);
      take(result.listing);
      return result.thread;
    },
    [take],
  );

  const create = useCallback(
    (anchor: CommentAnchor, body: string, breakpoint?: string) => run('', { anchor, body, breakpoint }),
    [run],
  );
  const reply = useCallback((id: string, body: string) => run('/reply', { id, body }), [run]);
  const resolve = useCallback((id: string, resolved: boolean) => run('/resolve', { id, resolved }), [run]);
  const move = useCallback(
    (id: string, anchor: CommentAnchor, breakpoint?: string) => run('/move', { id, anchor, breakpoint }),
    [run],
  );
  const remove = useCallback((id: string) => run('/delete', { id }), [run]);
  /** Hand a thread to Claude, or take it back. */
  const ask = useCallback((id: string, asking: boolean) => run('/ask', { id, asking }), [run]);

  return { threads, load, reload, create, reply, resolve, move, remove, ask };
}
