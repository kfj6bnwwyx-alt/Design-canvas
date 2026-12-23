// Which boards were saved by the canvas's own tabs, one upon the other, so a tab that missed some (it was hidden, or its
// connection dropped) can be told whether everything since the board it has was another tab's work. It can then carry
// that into its undo steps; a board that came any other way (a pull, an edit by hand) starts them over. In memory only.

/** The most saves remembered: a tab further behind than this starts over. */
const MAX_SAVES = 1000;

type Stamp = number | null;

export class SaveChain {
  /** The stamp each tab's save was built on, by its own. Null: there was no board. */
  private readonly from = new Map<number, Stamp>();

  /** A tab's save took the board from one stamp to the next. */
  saved(from: Stamp, to: number): void {
    this.from.set(to, from);
    if (this.from.size > MAX_SAVES) this.from.delete(this.from.keys().next().value as number);
  }

  /** Whether tabs' saves alone lead from the board stamped `since` to the one stamped `now`. */
  leads(since: Stamp, now: Stamp): boolean {
    // Every save's stamp is later than the one before, so this ends.
    let at: Stamp | undefined = now;
    while (typeof at === 'number' && at !== since) at = this.from.get(at);
    return at === since;
  }
}
