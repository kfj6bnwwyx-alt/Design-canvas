import { useCallback, useEffect, useState } from 'react';
import { type CommentAnchor, parseThread, type Thread } from '../shared/comment.ts';
import { useServerEvent } from './serverEvents.ts';

const API = '/__canvas/api/comments';

const threadsOf = (list: unknown): Thread[] =>
  Array.isArray(list) ? list.map(parseThread).filter((t): t is Thread => !!t) : [];

async function post(path: string, body: unknown): Promise<{ threads: Thread[]; thread: Thread | null }> {
  const res = await fetch(API + path, {
    method: 'POST',
    headers: { 'content-type': 'application/json' },
    body: JSON.stringify(body),
  });
  const data = (await res.json().catch(() => null)) as { threads?: unknown; thread?: unknown; error?: string } | null;
  if (!res.ok) throw new Error(data?.error ?? `${res.status}`);
  return { threads: threadsOf(data?.threads), thread: parseThread(data?.thread) };
}

/** Comment threads as the server holds them (`.canvas/comments.json`), kept in step through the event stream. */
export function useComments() {
  const [threads, setThreads] = useState<Thread[]>([]);

  useEffect(() => {
    fetch(API)
      .then((r) => r.json())
      .then((data: { threads?: unknown }) => setThreads(threadsOf(data?.threads)))
      .catch(() => {});
  }, []);

  useServerEvent('comments', (list) => setThreads(threadsOf(list)));

  const run = useCallback(async (path: string, body: unknown) => {
    const result = await post(path, body);
    setThreads(result.threads);
    return result.thread;
  }, []);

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

  return { threads, create, reply, resolve, move, remove };
}
