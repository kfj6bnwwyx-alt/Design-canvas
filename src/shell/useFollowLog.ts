import { type RefObject, useEffect, useRef } from 'react';

/**
 * Keeps the end of a conversation in view as it grows. Someone who went to look at one turn isn't pulled away by words
 * of another still arriving: only something new to read or answer (`news`) takes them to the end again.
 */
export function useFollowLog(
  log: RefObject<HTMLElement | null>,
  end: RefObject<HTMLElement | null>,
  news: string,
  words: string,
) {
  const looking = useRef(false);

  useEffect(() => {
    if (!log.current || !end.current || typeof ResizeObserver === 'undefined') return;
    return catchUpOnShow(log.current, end.current);
  }, [log, end]);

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

/**
 * Scrolling does nothing to a log that is out of sight, so one that was at its end as it went is taken to the end again
 * as it shows. Returns what stops watching.
 */
function catchUpOnShow(log: HTMLElement, end: HTMLElement): () => void {
  let atEnd = true;
  /** Whether to go to the end as it shows, or null while it is showing. */
  let resume: boolean | null = null;
  const onScroll = () => {
    if (log.clientHeight) atEnd = end.getBoundingClientRect().bottom <= log.getBoundingClientRect().bottom + 1;
  };
  const sizes = new ResizeObserver(() => {
    if (!log.clientHeight) resume ??= atEnd;
    else {
      if (resume) end.scrollIntoView({ block: 'end' });
      resume = null;
    }
  });
  log.addEventListener('scroll', onScroll);
  sizes.observe(log);
  return () => {
    log.removeEventListener('scroll', onScroll);
    sizes.disconnect();
  };
}
