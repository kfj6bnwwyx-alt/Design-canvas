import { useEffect } from 'react';
import { type ClipboardBoard, onCopy, onPaste } from './clipboardEvents.ts';
import { useLatest } from './useLatest.ts';

/** ⌘C and ⌘V on the board, as the browser's `copy` and `paste` events (clipboardEvents.ts). */
export function useClipboardEvents(board: ClipboardBoard) {
  const latest = useLatest(board);
  useEffect(() => {
    const copy = (e: ClipboardEvent) => onCopy(e, latest.current);
    const paste = (e: ClipboardEvent) => onPaste(e, latest.current);
    document.addEventListener('copy', copy);
    document.addEventListener('paste', paste);
    return () => {
      document.removeEventListener('copy', copy);
      document.removeEventListener('paste', paste);
    };
  }, [latest]);
}
