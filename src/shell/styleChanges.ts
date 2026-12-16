// How many times each screen's page has changed its own stylesheets, as its inspector counts them (inspector/
// styleChanges.ts). A hot update that swaps a stylesheet says no new hello, so verification (reloadForCheck.ts) reads
// this beside `pageLoads` to tell a page that took an update from one that took nothing. Per page: a new hello starts
// over, and only the page's own change in the count matters.

const counts = new Map<string, number>();
const waiting = new Map<string, () => void>();

/** How long a screen is let answer a look at its styles, in ms: a page that is reloading says nothing. */
export const CHECK_TIMEOUT = 400;

let seq = 0;

export const styleChanges = {
  /** What a screen's page said the count is now. */
  set: (frameId: string, count: number) => void counts.set(frameId, count),
  count: (frameId: string) => counts.get(frameId) ?? 0,
  /** A page said hello: its count starts again. */
  reset: (frameId: string) => void counts.delete(frameId),
  /** An answer to a look with this request id. */
  answered: (requestId: string) => waiting.get(requestId)?.(),
  /**
   * Ask each of these screens to look at its styles (an adopted sheet replaced is announced by nothing) and resolve
   * once all have answered, or `timeout` ms have passed.
   */
  refresh: (
    frameIds: readonly string[],
    send: (frameId: string, requestId: string) => void,
    timeout = CHECK_TIMEOUT,
  ): Promise<void> =>
    Promise.all(
      frameIds.map(
        (frameId) =>
          new Promise<void>((resolve) => {
            const requestId = `s${++seq}`;
            const done = () => {
              clearTimeout(timer);
              waiting.delete(requestId);
              resolve();
            };
            const timer = setTimeout(done, timeout);
            waiting.set(requestId, done);
            send(frameId, requestId);
          }),
      ),
    ).then(() => undefined),
};
