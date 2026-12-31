import { type Dispatch, type SetStateAction, useCallback, useEffect, useRef } from 'react';
import type { EditPages } from '../model/editPages.ts';
import type { TrackedEdit } from '../model/edits.ts';
import { mergeEdits, sameEdits } from '../model/editsMerge.ts';
import { keptOf, withHeld } from '../model/savedEditsParse.ts';
import { fetchEdits, heldEdits, holdEdits, type ProjectEdits, releaseHeldEdits, sendEdits } from './savedEdits.ts';
import { useServerEvent } from './serverEvents.ts';
import { useLatest } from './useLatest.ts';

const SAVE_DELAY = 300;
/** Saves held back in a row before leaving it to the next change: the project's edits keep moving on. */
const MAX_MERGES = 3;

interface EditsList {
  edits: TrackedEdit[];
  setEdits: Dispatch<SetStateAction<TrackedEdit[]>>;
  /** The list as it stands, ahead of React's render. */
  latest: { readonly current: TrackedEdit[] };
  /** Take a list with another browser's changes in it: previews, and undo's steps, follow. */
  adopt: (merged: TrackedEdit[]) => void;
  /** Whether Claude has been sent an edit. */
  isSent?: (id: string) => boolean;
  /** Whether a sent edit is in the source, checked. */
  isVerified?: (t: TrackedEdit) => boolean;
  /** Which addresses are one page for edits. */
  pages?: EditPages;
}

/** What this tab knows of the project's edits. */
interface InProject {
  /** The edits the project held when this tab was last in step with it: what a merge starts from. */
  base: TrackedEdit[];
  /** Their revision, which a save says it was built on. */
  revision: string | null;
  /** The very list that needs no saving: nothing is written until the list is another, so a project whose file
   *  couldn't be read (an older version, say) isn't wiped by an empty list on its own. */
  settled: TrackedEdit[] | null;
}

/**
 * Load the project's edits once the target is known (before any are made, in practice; any made meanwhile are kept),
 * with what the browser held on top, then save to the project after each change, debounced. Another browser's save is
 * merged in as it's heard of, and as a save of this tab's is held back for it (`mergeEdits`). On the way out the
 * browser holds what wasn't sent, and the next load sends it.
 */
export function useSavedEdits(target: string | null, list: EditsList) {
  const { edits, setEdits, latest } = list;
  const now = useLatest(list);
  const loadedFor = useRef<string | null>(null);
  const known = useRef<InProject>({ base: [], revision: null, settled: null });
  // Whether what browser storage holds is this tab's to let go of: another tab may have left its own there.
  const holding = useRef(false);
  // One save or look at a time, in order, so an older list can't land after a newer one.
  const queue = useRef<Promise<void>>(Promise.resolve());

  /** Merge the project's edits, saved by another browser, into this tab's. */
  const takeIn = useCallback(
    ({ edits: theirs, revision }: ProjectEdits) => {
      const mine = latest.current;
      const { isSent, isVerified, pages } = now.current;
      const merged = mergeEdits(known.current.base, mine, theirs, { isSent, isVerified, pages });
      const next = sameEdits(merged, mine) ? mine : merged;
      known.current = { base: theirs, revision, settled: sameEdits(next, theirs) ? next : null };
      if (next !== mine) now.current.adopt(next);
    },
    [latest, now],
  );

  /** Save the list as it stands when its turn comes, merged first with a save it didn't know of. */
  const save = useCallback(
    async (to: string, tries = MAX_MERGES): Promise<void> => {
      const mine = latest.current;
      if (loadedFor.current !== to || mine === known.current.settled) return;
      const sent = await sendEdits(mine, known.current.revision);
      if (sent.kind === 'kept') {
        known.current = { base: keptOf(mine), revision: sent.revision, settled: mine };
        if (holding.current && latest.current === mine) {
          releaseHeldEdits(to);
          holding.current = false;
        }
      }
      if (sent.kind !== 'behind' || tries === 0) return;
      const theirs = await fetchEdits();
      if (!theirs) return;
      takeIn(theirs);
      await save(to, tries - 1);
    },
    [latest, takeIn],
  );

  useEffect(() => {
    if (!target) return;
    let current = true;
    const held = heldEdits(target);
    fetchEdits().then((project) => {
      if (!current) return;
      const saved = project?.edits ?? [];
      const loaded = withHeld(saved, held);
      holding.current = held !== null;
      setEdits((made) => {
        // A new list when the browser held something, even if it adds nothing: the project is still to be told.
        const next =
          loaded.length || held ? [...loaded.filter((s) => !made.some((t) => t.edit.id === s.edit.id)), ...made] : made;
        // What the browser held isn't in the project yet, nor what was made meanwhile: leaving it unsettled sends it.
        const settled = held || made.length ? null : next;
        known.current = { base: saved, revision: project?.revision ?? null, settled };
        return next;
      });
      loadedFor.current = target;
    });
    return () => {
      current = false;
    };
  }, [target, setEdits]);

  useEffect(() => {
    if (!target || loadedFor.current !== target || edits === known.current.settled) return;
    const t = setTimeout(() => {
      queue.current = queue.current.then(() => save(target));
    }, SAVE_DELAY);
    return () => clearTimeout(t);
  }, [target, edits, save]);

  // Another browser's save, told as it lands, and on connecting again for one missed while the connection was down. By
  // the time its turn comes, a save of this tab's own has had its answer, so it is known by its revision.
  useServerEvent(
    'tracked-edits',
    (data) => {
      const revision = (data as { revision?: unknown } | null)?.revision;
      queue.current = queue.current.then(async () => {
        if (loadedFor.current !== target || revision === known.current.revision) return;
        const theirs = await fetchEdits();
        if (theirs && theirs.revision !== known.current.revision) takeIn(theirs);
      });
    },
    !!target,
  );

  useEffect(() => {
    if (!target) return;
    const flush = () => {
      if (loadedFor.current !== target || latest.current === known.current.settled) return;
      holdEdits(target, latest.current, known.current.base);
      holding.current = true;
    };
    window.addEventListener('pagehide', flush);
    return () => window.removeEventListener('pagehide', flush);
  }, [target, latest]);
}
