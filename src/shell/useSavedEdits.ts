import { type Dispatch, type SetStateAction, useEffect, useRef } from 'react';
import type { TrackedEdit } from './edits.ts';
import { loadEdits, saveEdits } from './savedEdits.ts';
import { useLatest } from './useLatest.ts';

const SAVE_DELAY = 300;

/**
 * Load the saved edits once the target is known (before any are made, in practice; any made
 * meanwhile are kept), then save after each change, debounced, and on the way out.
 */
export function useSavedEdits(
  target: string | null,
  edits: TrackedEdit[],
  setEdits: Dispatch<SetStateAction<TrackedEdit[]>>,
) {
  const latest = useLatest(edits);
  const loadedFor = useRef<string | null>(null);
  // The list as it stood right after loading: nothing is written until it changes, so storage
  // that couldn't be read (an older version, say) isn't wiped by an empty list on its own.
  const asLoaded = useRef<TrackedEdit[] | null>(null);
  useEffect(() => {
    if (!target || loadedFor.current === target) return;
    loadedFor.current = target;
    const saved = loadEdits(target);
    setEdits((list) => {
      const next = saved.length ? [...saved.filter((s) => !list.some((t) => t.edit.id === s.edit.id)), ...list] : list;
      asLoaded.current = next;
      return next;
    });
  }, [target, setEdits]);
  useEffect(() => {
    if (!target || loadedFor.current !== target || edits === asLoaded.current) return;
    const t = setTimeout(() => saveEdits(target, edits), SAVE_DELAY);
    return () => clearTimeout(t);
  }, [target, edits]);
  useEffect(() => {
    if (!target) return;
    const flush = () => {
      if (loadedFor.current === target && latest.current !== asLoaded.current) saveEdits(target, latest.current);
    };
    window.addEventListener('pagehide', flush);
    return () => window.removeEventListener('pagehide', flush);
  }, [target, latest]);
}
