import { useCallback, useEffect, useMemo, useRef, useState } from 'react';
import type { Notice } from './noticeText.ts';

/** How long a screen's notice stays: long enough to read a sentence. */
const SHOWN_MS = 5000;

/** A short message on one screen at a time, such as why it can't be inspected, that goes by itself. */
export function useNotice() {
  const [current, setCurrent] = useState<Notice | null>(null);
  const timer = useRef(0);
  const clear = useCallback(() => {
    clearTimeout(timer.current);
    setCurrent(null);
  }, []);
  const show = useCallback((screen: string, text: string, why = false) => {
    clearTimeout(timer.current);
    setCurrent({ screen, text, ...(why && { why }) });
    timer.current = window.setTimeout(() => setCurrent(null), SHOWN_MS);
  }, []);
  useEffect(() => () => clearTimeout(timer.current), []);
  return useMemo(() => ({ current, show, clear }), [current, show, clear]);
}
