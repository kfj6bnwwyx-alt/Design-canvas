import { useState } from 'react';

/** A line over the board and how to dismiss it. */
export interface Dismissable {
  text: string;
  dismiss: () => void;
}

/** Lines of text the person can each dismiss for this page load: what they've dismissed stays dismissed. */
export function useDismissable(texts: readonly string[]): Dismissable[] {
  const [gone, setGone] = useState<readonly string[]>([]);
  return texts.filter((t) => !gone.includes(t)).map((text) => ({ text, dismiss: () => setGone((g) => [...g, text]) }));
}
