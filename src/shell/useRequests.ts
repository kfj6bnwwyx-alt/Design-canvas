import { useRef } from 'react';

/** Asking a screen's inspector something: each question has an id, and its answer comes back as a message with that id. */
export function useRequests<Answer extends { requestId: string }>(prefix: string, timeout: number) {
  const waiting = useRef(new Map<string, (answer: Answer) => void>());
  const seq = useRef(0);

  return {
    /** Sends with a new id. Resolves to the answer, or null if the screen doesn't answer in time. */
    ask: (send: (requestId: string) => void) =>
      new Promise<Answer | null>((resolve) => {
        const requestId = `${prefix}${++seq.current}`;
        const timer = setTimeout(() => {
          waiting.current.delete(requestId);
          resolve(null);
        }, timeout);
        waiting.current.set(requestId, (answer) => {
          clearTimeout(timer);
          resolve(answer);
        });
        send(requestId);
      }),
    /** Hand on a reply; one no question is waiting for goes nowhere. */
    answered: (answer: Answer) => {
      waiting.current.get(answer.requestId)?.(answer);
      waiting.current.delete(answer.requestId);
    },
  };
}
