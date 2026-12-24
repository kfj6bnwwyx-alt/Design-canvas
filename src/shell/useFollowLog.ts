import { type RefObject, useEffect, useRef } from 'react';

/**
 * Keeps the end of a conversation in view as it grows. Someone who went to look at one turn isn't pulled away by words
 * of another still arriving: only something new to read or answer (`news`) takes them to the end again.
 */
export function useFollowLog(end: RefObject<HTMLElement | null>, news: string, words: number | undefined) {
  const looking = useRef(false);

  // biome-ignore lint/correctness/useExhaustiveDependencies: follows the conversation as it grows
  useEffect(() => {
    if (!looking.current) end.current?.scrollIntoView({ block: 'end' });
  }, [words]);
  // biome-ignore lint/correctness/useExhaustiveDependencies: a turn or a question more, whatever it says
  useEffect(() => {
    looking.current = false;
    end.current?.scrollIntoView({ block: 'end' });
  }, [news]);

  return {
    /** Show this turn, and stay on it. */
    show: (turn: Element | null | undefined) => {
      if (!turn) return;
      looking.current = true;
      turn.scrollIntoView({ block: 'start' });
    },
  };
}
