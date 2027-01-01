import { type RefObject, useState } from 'react';

/**
 * What has been typed into a field and not yet applied. It is dropped when the value changes underneath it, but not
 * while the field is being typed in: the page's styles may change at any time.
 */
export function useFieldDraft(value: string | number, input: RefObject<HTMLInputElement | null>) {
  const [draft, setDraft] = useState<string | null>(null);
  const [draftFor, setDraftFor] = useState(value);
  if (draftFor !== value) {
    setDraftFor(value);
    if (document.activeElement !== input.current) setDraft(null);
  }
  return [draft, setDraft] as const;
}
