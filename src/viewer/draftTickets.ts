// Whose word a draft's frame gives. A draft runs in a process of its own, so the board hears no pointer over it and has
// only the page's word for where the pointer is. A published draft has no script but the inspector (server/publish/
// draftPage.ts), so the inspector's word is true there; but a link in the draft can take its frame to any site, whose
// page the browser gives the same opaque origin. So the first page to say hello in a draft's frame, which is the draft,
// is given a ticket that its inspector sends with every message, and no later page is given one.

import type { ScreenSource } from '../shared/published.ts';

const makeTicket = (): string =>
  Array.from(crypto.getRandomValues(new Uint32Array(4)), (n) => n.toString(36)).join('-');

/** `draft`: the draft's own inspector. `other`: any page the board can only guess about. `forged`: not to be heard. */
type Word = 'draft' | 'other' | 'forged';

export class DraftTickets {
  /** The ticket each draft's frame was given; null once another page has said hello there. */
  private readonly given = new WeakMap<Element, string | null>();

  constructor(private readonly make: () => string = makeTicket) {}

  /** A page said hello in `frame`: the ticket to welcome it with, if it's the draft itself. */
  hello(frame: Element | undefined, source: ScreenSource | undefined): string | undefined {
    if (!frame || source?.kind !== 'draft') return undefined;
    const ticket = this.given.has(frame) ? null : this.make();
    this.given.set(frame, ticket);
    return ticket ?? undefined;
  }

  /** Whose word a message from `frame` is, by the ticket it came with. While a draft holds one, nothing else there is heard. */
  wordOf(frame: Element | undefined, ticket: unknown): Word {
    const given = frame && this.given.get(frame);
    if (!given) return 'other';
    return ticket === given ? 'draft' : 'forged';
  }
}
