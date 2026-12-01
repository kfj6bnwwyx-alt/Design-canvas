// The order the comments panel lists threads in: open first, resolved after, each oldest first.

import type { Thread } from '../shared/comment.ts';

export function orderThreads(threads: Thread[], numbers: Map<string, number>): Thread[] {
  const n = (t: Thread) => numbers.get(t.id) ?? 0;
  return [...threads].sort((a, b) => Number(a.resolved) - Number(b.resolved) || n(a) - n(b));
}

export const openCount = (threads: Thread[]): number => threads.filter((t) => !t.resolved).length;
