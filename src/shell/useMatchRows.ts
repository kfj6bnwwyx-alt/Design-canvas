// The matches Show similar has on the board, read from each screen's page for the form that makes a component of them.

import { useEffect, useMemo, useRef, useState } from 'react';
import { draftSlug } from '../shared/drafts.ts';
import { MAX_READ_MATCHES, type MatchRead } from '../shared/makeComponent.ts';
import type { FrameModel } from './board.ts';
import type { Inspectors } from './bridge.ts';
import { type MatchRow, matchKey, matchRows } from './makeForm.ts';
import type { askMatches, MatchesRead } from './matchReads.ts';
import { similarCounts } from './similarCounts.ts';
import type { SimilarApi } from './useSimilar.ts';

/** How long after the counts change the screens are read, in ms: they come one after another. */
export const READ_AFTER = 150;

interface Sources {
  similar: SimilarApi;
  frames: readonly FrameModel[];
  inspectors: Pick<Inspectors, 'send'>;
}

/** A screen that shows the app's page as it is: not a draft, nor a version with edits of its own. */
export const isPlain = (f: FrameModel | undefined): f is FrameModel => !!f && !f.variant && draftSlug(f.path) === null;

/** What each screen of the app has that is alike, read again whenever what they count changes. */
export function useMatchReads(on: boolean, { similar, frames, inspectors }: Sources, ask: typeof askMatches) {
  const [reads, setReads] = useState<ReadonlyMap<string, MatchesRead>>(new Map());
  const seen = useRef(new Map<string, MatchRead>());
  const { version } = similar;
  const latest = useRef({ frames, list: similar.list });
  latest.current = { frames, list: similar.list };
  // biome-ignore lint/correctness/useExhaustiveDependencies: `version` says when to look again
  useEffect(() => {
    if (!on) {
      seen.current.clear();
      setReads(new Map());
      return;
    }
    let here = true;
    const timer = setTimeout(async () => {
      const { frames, list } = latest.current;
      const own = similarCounts.subject()?.frameId;
      const plain = frames.filter(
        (f) => isPlain(f) && (f.id === own || list.some((c) => c.frameId === f.id && c.count)),
      );
      const said = await Promise.all(plain.map(async (f) => [f.id, await ask(inspectors, f.id)] as const));
      if (!here) return;
      // A screen that didn't answer has what it had.
      setReads((had) => {
        const next = new Map<string, MatchesRead>();
        for (const [id, read] of said) {
          const stands = read ?? had.get(id);
          if (stands) next.set(id, stands);
        }
        return next;
      });
    }, READ_AFTER);
    return () => {
      here = false;
      clearTimeout(timer);
    };
  }, [on, version]);
  return { reads, seen: seen.current };
}

/** The matches on the board and those taken out, in the order they were first seen. */
export function useMatchRows({ reads, seen }: ReturnType<typeof useMatchReads>, similar: SimilarApi) {
  const subject = similarCounts.subject();
  return useMemo(() => {
    const now = [...reads.values()].flatMap((r) => r.matches.filter((m) => m !== null));
    for (const m of now) seen.set(matchKey(m), m);
    const kept = new Set([...now, ...similar.out].map(matchKey));
    const own = subject ?? { page: '', selector: '' };
    return matchRows(
      [...seen].filter(([key]) => kept.has(key)).map(([, m]) => m),
      similar.out,
      own,
    );
  }, [reads, seen, similar.out, subject]);
}

/** How many there are in all, each page once, where a screen has more than it was read for. */
export function moreText(reads: ReadonlyMap<string, MatchesRead>, rows: number): string | null {
  const unread = Math.max(0, ...[...reads.values()].map((r) => (r.count ?? 0) - r.matches.length));
  if (!unread && rows <= MAX_READ_MATCHES) return null;
  return `There are more. ${MAX_READ_MATCHES} at most are replaced at once.`;
}

/** What to look at in each screen again: the matches chosen, by what finds them there. */
export function planOf(reads: ReadonlyMap<string, MatchesRead>, chosen: readonly MatchRow[]) {
  const keys = new Set(chosen.map((r) => r.key));
  return [...reads].map(([frameId, { matches }]) => ({
    frameId,
    refs: matches.filter((m) => m !== null).filter((m) => keys.has(matchKey(m))),
  }));
}
