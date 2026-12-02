import { type DocPlacement, PLACE_DOCS_EVENT } from '../src/shared/docPlacement.ts';
import { MAX_DOCS } from '../src/shared/docs.ts';
import type { EventStream } from './events.ts';

/**
 * Cards for the documents Claude makes. With a board open, the request goes to it at once; with none, it waits here and
 * goes to the next board that connects, so a document written while nobody was looking still turns up. Only in memory:
 * a canvas restarted before then forgets, and the document is still in the outline's Not on the board list.
 */
export class DocPlacements {
  private waiting: DocPlacement[] = [];

  constructor(private readonly events: Pick<EventStream, 'send' | 'listeners'>) {}

  /** Ask for a card: `placed` if a board was open to ask, `waiting` if it's kept for the next one. */
  place(placement: DocPlacement): 'placed' | 'waiting' {
    if (this.events.listeners > 0) {
      this.events.send(PLACE_DOCS_EVENT, { docs: [placement] });
      return 'placed';
    }
    this.waiting = [...this.waiting.filter((p) => p.slug !== placement.slug), placement].slice(-MAX_DOCS);
    return 'waiting';
  }

  /**
   * What a board that's just connected should place, by event, for its catch-up: handed over once, so a second tab
   * opening doesn't place the same cards again.
   */
  takeWaiting(): Record<string, unknown> {
    if (!this.waiting.length) return {};
    const docs = this.waiting;
    this.waiting = [];
    return { [PLACE_DOCS_EVENT]: { docs } };
  }
}
