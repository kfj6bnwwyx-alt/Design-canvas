import { useEffect, useState } from 'react';
import type { Owner } from '../shared/components.ts';
import { askOwner, type OwnerSubject, ownerKey } from './ownerAsk.ts';
import { useServerEvent } from './serverEvents.ts';

export interface OwnerAnswer {
  /** No answer has come yet. */
  waiting: boolean;
  /** Null while waiting, and when the server couldn't say. */
  owner: Owner | null;
  /** The project's build could say where each element is written, and this page doesn't. */
  couldMark: boolean;
}

/** How long a selection rests before it is asked about, so going through several asks only about the last. */
export const REST = 120;

/**
 * Where the selected element is written, or null with nothing to say it of. Asked for each element, and again each time
 * the project's code changes, the last answer standing until the next comes. An answer for another element is dropped.
 */
export function useOwner(subject: OwnerSubject | null): OwnerAnswer | null {
  const [changes, setChanges] = useState(0);
  const changed = () => setChanges((n) => n + 1);
  useServerEvent('code-changed', changed);
  // Connected again: some change may have been missed.
  useServerEvent('board-now', changed);
  const [said, setSaid] = useState<{ key: string; owner: Owner | null } | null>(null);
  const key = subject && ownerKey(subject);
  // biome-ignore lint/correctness/useExhaustiveDependencies: `key` says which element, and what of it, is asked about
  useEffect(() => {
    if (!subject || key === null) return;
    let here = true;
    const rested = setTimeout(() => {
      void askOwner(subject.el).then((owner) => here && setSaid({ key, owner }));
    }, REST);
    return () => {
      here = false;
      clearTimeout(rested);
    };
  }, [key, changes]);
  if (!subject) return null;
  const answered = said?.key === key;
  return { waiting: !answered, owner: answered ? said.owner : null, couldMark: subject.couldMark };
}
