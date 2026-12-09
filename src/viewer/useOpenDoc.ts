import { useCallback, useState } from 'react';
import type { Doc } from '../shell/board.ts';

/** The document open to read over the board, if any. Closing it puts focus back on its card. */
export function useOpenDoc() {
  const [openDoc, setOpenDoc] = useState<Doc | null>(null);
  const open = useCallback((card: Doc) => setOpenDoc(card), []);
  const close = useCallback(() => {
    if (!openDoc) return;
    setOpenDoc(null);
    // After the dialog has gone, which takes focus with it.
    const id = openDoc.id;
    requestAnimationFrame(() => document.querySelector<HTMLElement>(`[data-doc-id="${CSS.escape(id)}"]`)?.focus());
  }, [openDoc]);
  return { openDoc, open, close };
}
