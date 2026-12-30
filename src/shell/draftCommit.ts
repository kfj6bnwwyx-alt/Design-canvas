// How a field's typed draft is applied by something other than the field. React's events are off while a change is
// being drawn, so a field taken away by one never hears its blur, and whoever takes it has to ask.
import { type RefObject, useLayoutEffect } from 'react';

const commits = new WeakMap<Element, () => void>();

/** Offer the field's commit, as it was last drawn: it writes to what the field then belonged to. */
export function useDraftCommit(field: RefObject<HTMLInputElement | null>, commit: () => void): void {
  useLayoutEffect(() => {
    if (field.current) commits.set(field.current, commit);
  });
}

export const draftCommitOf = (field: Element): (() => void) | undefined => commits.get(field);
