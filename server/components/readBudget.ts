// What one read of a project's code may go over: characters, for each file by its length, and time for them all. A
// clone's files are untrusted and reading one holds up the whole canvas, so whatever may go over the same text again
// asks this first. A read that ran out is *not all read*, never given as if it were whole.

/** How often each character of a file may be gone over, and what the smallest may have. */
const AGAIN = 20;
const LEAST = 100_000;
/** What asking costs by itself, so that many small steps count too. */
const STEP = 16;

/** How long one read may take, in ms. */
export const READ_MS = 2000;

export class ReadBudget {
  private left = LEAST;
  private out = false;
  private readonly until: number;

  constructor(
    ms = READ_MS,
    private readonly now: () => number = () => performance.now(),
  ) {
    this.until = now() + ms;
  }

  /** Begin on a file of this length; false when there is no time for another. */
  file(length: number): boolean {
    this.left = length * AGAIN + LEAST;
    this.out = this.now() > this.until;
    return !this.out;
  }

  /** Take what going over so many characters costs; false once the file's share or the time has run out. */
  spend(chars: number): boolean {
    this.left -= chars + STEP;
    if (this.left < 0 || this.now() > this.until) this.out = true;
    return !this.out;
  }

  /** The file begun last was not gone over to its end. */
  get ranOut(): boolean {
    return this.out;
  }
}
