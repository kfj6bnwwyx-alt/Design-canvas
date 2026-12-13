import { randomUUID } from 'node:crypto';
import { type DocPlacement, PLACE_DOCS_EVENT } from '../src/shared/docPlacement.ts';
import { MAX_DOCS } from '../src/shared/docs.ts';
import { type DocCardQueue, memoryQueue } from './docCardQueue.ts';
import type { EventStream } from './events.ts';

/**
 * Cards for the documents Claude makes. Each request is kept in a queue, in `.canvas/doc-cards.json`, until a board
 * claims it: one asks every open board at once and each connecting board is told what's still queued, so a document
 * written while nobody was looking still turns up, after a restart too. A board claims a request before it places
 * the card, and only the first to claim it does, so several tabs make one card between them.
 */
export class DocPlacements {
  private queue: DocPlacement[] = [];

  constructor(
    private readonly events: Pick<EventStream, 'send' | 'listeners'>,
    private readonly file: DocCardQueue = memoryQueue,
  ) {}

  /** Pick up the requests an earlier run left. */
  async load(): Promise<void> {
    this.queue = (await this.file.read().catch(() => [])).slice(-MAX_DOCS);
  }

  /** Ask for a card: `placed` if a board was open to ask, `waiting` if it's kept for the next one. */
  place(placement: Omit<DocPlacement, 'id'>): 'placed' | 'waiting' {
    const request = { ...placement, id: randomUUID() };
    this.queue = [...this.queue.filter((p) => p.slug !== request.slug), request].slice(-MAX_DOCS);
    this.file.write(this.queue);
    if (this.events.listeners === 0) return 'waiting';
    this.events.send(PLACE_DOCS_EVENT, { docs: [request] });
    return 'placed';
  }

  /** What a board that's just connected should place, by event, for its catch-up: whatever no board has claimed. */
  pending(): Record<string, unknown> {
    return this.queue.length ? { [PLACE_DOCS_EVENT]: { docs: this.queue } } : {};
  }

  /** Of these requests, the ones still unclaimed, now the caller's alone: a second claim of one gets nothing. */
  claim(ids: string[]): string[] {
    const won = ids.filter((id, i) => ids.indexOf(id) === i && this.queue.some((p) => p.id === id));
    if (!won.length) return [];
    this.queue = this.queue.filter((p) => !p.id || !won.includes(p.id));
    this.file.write(this.queue);
    return won;
  }
}
