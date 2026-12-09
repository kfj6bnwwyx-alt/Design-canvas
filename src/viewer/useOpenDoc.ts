import { useCallback, useRef, useState } from 'react';
import type { Doc } from '../shell/board.ts';
import { focusBack } from './focusBack.ts';

/**
 * The document open to read over the board, if any. Closing it puts focus back on what opened it: the card, or the
 * outline's list when it was picked there.
 */
export function useOpenDoc() {
  const [openDoc, setOpenDoc] = useState<Doc | null>(null);
  const opener = useRef<Element | null>(null);
  const open = useCallback((card: Doc) => {
    opener.current = document.activeElement;
    setOpenDoc(card);
  }, []);
  const close = useCallback(() => {
    if (!openDoc) return;
    setOpenDoc(null);
    // After the dialog has gone, which takes focus with it; unless something has been focused since.
    const id = openDoc.id;
    const from = opener.current;
    opener.current = null;
    requestAnimationFrame(() =>
      focusBack(from, () => document.querySelector<HTMLElement>(`[data-doc-id="${CSS.escape(id)}"]`)),
    );
  }, [openDoc]);
  return { openDoc, open, close };
}
