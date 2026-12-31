// What's typed to Claude, kept outside the part it's typed in: one that fails is drawn afresh (PartBoundary.tsx).
import { useEffect, useState } from 'react';

interface Draft {
  text: string;
  /** The last sentence put in it from elsewhere. */
  seed?: string;
}

/** Claude's message box. */
export const claudeDraft: Draft = { text: '' };

/** The box at what's selected. */
export const askDraft: Draft = { text: '' };

/** A field's text, which is `draft`'s whenever the field is made again. */
export function useKeptText(draft: Draft) {
  const [text, setText] = useState(draft.text);
  useEffect(() => {
    draft.text = text;
  }, [draft, text]);
  return [text, setText] as const;
}
