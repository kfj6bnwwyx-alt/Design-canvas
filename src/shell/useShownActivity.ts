import { useEffect, useRef } from 'react';
import type { ActivityViewApi } from './useActivityView.ts';

interface Calls {
  /** Claude's panel shows. */
  shown: boolean;
  /** How many approvals and questions wait in the conversation. */
  waiting: number;
  /** What went wrong, said in the conversation: another value each time it is said, the same words or not. */
  error: unknown;
  /** The requests in it that ended in an error. */
  failed: readonly string[];
}

/**
 * Activity in place of the conversation: seen only while it is on screen, and put away when something in the
 * conversation calls for the person.
 */
export function useShownActivity(view: ActivityViewApi, { shown, waiting, error, failed }: Calls): void {
  const { open, see, setOpen } = view;
  const showing = shown && open;
  useEffect(() => {
    if (showing) see();
  }, [showing, see]);
  useEffect(() => {
    if (waiting) setOpen(false);
  }, [waiting, setOpen]);
  useEffect(() => {
    if (error) setOpen(false);
  }, [error, setOpen]);
  // Only a failure not there before: an old one leaving the conversation is nothing to read.
  const known = useRef<ReadonlySet<string>>(new Set());
  useEffect(() => {
    if (failed.some((id) => !known.current.has(id))) setOpen(false);
    known.current = new Set(failed);
  }, [failed, setOpen]);
}
