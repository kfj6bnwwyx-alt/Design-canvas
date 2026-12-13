// Holding the event stream's word while this tab does what it would describe (SPEC.md phase 9). A rename made here is
// announced by the server before its answer arrives, and the announcement alone shows the old name gone: a card or an
// open document would look for a file that has just moved. So events wait for the work, and the latest is taken after.

export interface EventHold<T> {
  /** What to do with an event that isn't held; set on every render, so it is always the current one. */
  use: (apply: (event: T) => void) => void;
  /** An event from the stream: taken now, or kept (only the latest) until the work in hand has settled. */
  event: (event: T) => void;
  /** Run `work`, holding events until it and any other work in hand has settled, however it ends. */
  during: <W>(work: Promise<W>) => Promise<W>;
}

export function eventHold<T>(apply: (event: T) => void): EventHold<T> {
  let take = apply;
  let working = 0;
  let kept: { event: T } | null = null;
  const release = () => {
    working--;
    if (working > 0 || !kept) return;
    const { event } = kept;
    kept = null;
    take(event);
  };
  return {
    use: (next) => {
      take = next;
    },
    event: (event) => {
      if (working > 0) kept = { event };
      else take(event);
    },
    during: (work) => {
      working++;
      return work.finally(release);
    },
  };
}
