import { useEffect } from 'react';
import type { ActivityViewApi } from './useActivityView.ts';

interface Calls {
  /** Claude's panel shows. */
  shown: boolean;
  /** How many approvals and questions wait in the conversation. */
  waiting: number;
  /** What went wrong, said in the conversation. */
  error: string | null;
  /** How many requests in it ended in an error. */
  failed: number;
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
  useEffect(() => {
    if (failed) setOpen(false);
  }, [failed, setOpen]);
}
