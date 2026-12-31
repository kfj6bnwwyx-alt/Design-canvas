// How long one file may be gone over in a search. Each place in one is cheap to look at, and a clone's file can hold tens
// of thousands of them, so where the search is one nobody asked for in so many words, looking at the next asks first.

/** What is thrown when a file has had its time: nothing said of it so far stands. */
export class TookTooLong extends Error {}

const FILE_MS = 500;

export class Meter {
  private until = 0;

  constructor(
    private readonly ms = FILE_MS,
    private readonly now: () => number = () => performance.now(),
  ) {
    this.start();
  }

  start(): void {
    this.until = this.now() + this.ms;
  }

  /** Before each place that is looked at. */
  readonly step = (): void => {
    if (this.now() > this.until) throw new TookTooLong();
  };
}

/** For a search with no such limit. */
export const NO_METER = (): void => {};
