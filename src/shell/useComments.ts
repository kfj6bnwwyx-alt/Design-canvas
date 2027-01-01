import { useCallback, useEffect, useRef, useState } from 'react';
import { type CommentAnchor, parseThread, type Thread } from '../shared/comment.ts';
import type { ElementRef } from '../shared/elementRef.ts';
import type { CommentsLoad } from './commentsList.ts';
import { acting } from './pageKey.ts';
import { retryLoad } from './retryLoad.ts';
import { chosenRun } from './runChoiceStore.ts';
import { useServerEvent } from './serverEvents.ts';

const API = '/__canvas/api/comments';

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
  const res = await acting(API + path, {
    method: 'POST',
    headers: { 'content-type': 'application/json' },
    body: JSON.stringify(body),
  });
  const data = (await res.json().catch(() => null)) as { thread?: unknown; error?: string } | null;
  if (!res.ok) throw new Error(data?.error ?? `${res.status}`);
  return { listing: listingOf(data), thread: parseThread(data?.thread) };
}

interface NewComment {
  breakpoint?: string;
  /** It's on a document hidden from Claude, said here because the board's own save may still be on its way. */
  hidden?: boolean;
}

export interface CommentsApi {
  threads: Thread[];
  /** Whether the first list has arrived, and a way to ask for it again. */
  load: CommentsLoad;
  reload: () => void;
  create: (anchor: CommentAnchor, body: string, more?: NewComment) => Promise<Thread | null>;
  reply: (id: string, body: string) => Promise<Thread | null>;
  resolve: (id: string, resolved: boolean) => Promise<Thread | null>;
  move: (id: string, anchor: CommentAnchor, breakpoint?: string) => Promise<Thread | null>;
  remove: (id: string) => Promise<Thread | null>;
  /** A thread's element as its page says it now that the project leaves more out (describeAgain.ts). */
  describeAgain: (id: string, element: ElementRef) => Promise<Thread | null>;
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

  // `attempt` starts the load over from the panel's button; a failed one tries again by itself. Once a list has come,
  // by this fetch, an event or an answer to something sent, there's nothing left to load.
  const ready = useRef(false);
  ready.current = load === 'ready';
  // biome-ignore lint/correctness/useExhaustiveDependencies: attempt is the trigger
  useEffect(
    () =>
      retryLoad(
        async () => {
          if (ready.current) return true;
          const res = await acting(API);
          const listing = res.ok ? listingOf(await res.json()) : null;
          take(listing);
          return !!listing;
        },
        () => setLoad((l) => (l === 'ready' ? l : 'failed')),
      ),
    [take, attempt],
  );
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
    (anchor: CommentAnchor, body: string, more: NewComment = {}) => run('', { anchor, body, ...more, ...chosenRun() }),
    [run],
  );
  const reply = useCallback((id: string, body: string) => run('/reply', { id, body, ...chosenRun() }), [run]);
  const resolve = useCallback((id: string, resolved: boolean) => run('/resolve', { id, resolved }), [run]);
  const move = useCallback(
    (id: string, anchor: CommentAnchor, breakpoint?: string) => run('/move', { id, anchor, breakpoint }),
    [run],
  );
  const remove = useCallback((id: string) => run('/delete', { id }), [run]);
  const describeAgain = useCallback((id: string, element: ElementRef) => run('/describe', { id, element }), [run]);
  /** Hand a thread to Claude, or take it back. */
  const ask = useCallback((id: string, asking: boolean) => run('/ask', { id, asking, ...chosenRun() }), [run]);

  return { threads, load, reload, create, reply, resolve, move, remove, describeAgain, ask };
}
