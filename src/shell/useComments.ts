import { useCallback, useEffect, useRef, useState } from 'react';
import { type CommentAnchor, parseThread, type Thread } from '../shared/comment.ts';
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
  const rev = useRef(-1);
  const take = useCallback((listing: Listing | null) => {
    if (!listing || listing.rev <= rev.current) return;
    rev.current = listing.rev;
    setThreads(listing.threads);
  }, []);

  useEffect(() => {
    fetch(API)
      .then((r) => r.json())
      .then((data: unknown) => take(listingOf(data)))
      .catch(() => {});
  }, [take]);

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

  return { threads, create, reply, resolve, move, remove, ask };
}
