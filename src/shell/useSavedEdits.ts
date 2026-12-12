import { type Dispatch, type SetStateAction, useEffect, useRef } from 'react';
import type { TrackedEdit } from './edits.ts';
import { fetchEdits, heldEdits, holdEdits, releaseHeldEdits, sendEdits, withHeld } from './savedEdits.ts';
import { useLatest } from './useLatest.ts';

const SAVE_DELAY = 300;

/**
 * Load the project's edits once the target is known (before any are made, in practice; any made meanwhile are kept),
 * with what the browser held on top, then save to the project after each change, debounced. On the way out the
 * browser holds what wasn't sent, and the next load sends it.
 */
export function useSavedEdits(
  target: string | null,
  edits: TrackedEdit[],
  setEdits: Dispatch<SetStateAction<TrackedEdit[]>>,
) {
  const latest = useLatest(edits);
  const loadedFor = useRef<string | null>(null);
  // The list the project holds, as far as we know: nothing is written until the list differs from it, so a project
  // whose file couldn't be read (an older version, say) isn't wiped by an empty list on its own.
  const inProject = useRef<TrackedEdit[] | null>(null);
  const sending = useRef<Promise<void>>(Promise.resolve());

  useEffect(() => {
    if (!target) return;
    let current = true;
    const held = heldEdits(target);
    fetchEdits().then((saved) => {
      if (!current) return;
      const loaded = withHeld(saved, held);
      setEdits((list) => {
        // A new list when the browser held something, even if it adds nothing: the project is still to be told.
        const next =
          loaded.length || held ? [...loaded.filter((s) => !list.some((t) => t.edit.id === s.edit.id)), ...list] : list;
        // What the browser held isn't in the project yet: leaving it unequal sends it.
        inProject.current = held ? saved : next;
        return next;
      });
      loadedFor.current = target;
    });
    return () => {
      current = false;
    };
  }, [target, setEdits]);

  useEffect(() => {
    if (!target || loadedFor.current !== target || edits === inProject.current) return;
    const t = setTimeout(() => {
      // One at a time, in order, so an older list can't land after a newer one.
      sending.current = sending.current.then(async () => {
        if (!(await sendEdits(edits))) return;
        inProject.current = edits;
        if (latest.current === edits) releaseHeldEdits(target);
      });
    }, SAVE_DELAY);
    return () => clearTimeout(t);
  }, [target, edits, latest]);

  useEffect(() => {
    if (!target) return;
    const flush = () => {
      if (loadedFor.current === target && latest.current !== inProject.current)
        holdEdits(target, latest.current, inProject.current ?? []);
    };
    window.addEventListener('pagehide', flush);
    return () => window.removeEventListener('pagehide', flush);
  }, [target, latest]);
}
