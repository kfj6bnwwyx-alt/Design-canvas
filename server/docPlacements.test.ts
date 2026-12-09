import { describe, expect, it } from 'vitest';
import { DocPlacements } from './docPlacements.ts';

const stream = (listeners: number) => {
  const sent: { event: string; data: unknown }[] = [];
  return { sent, listeners, send: (event: string, data: unknown) => sent.push({ event, data }) };
};

describe('cards for the documents Claude makes', () => {
  it('asks an open board at once, once', () => {
    const events = stream(1);
    const cards = new DocPlacements(events);
    expect(cards.place({ slug: 'plan', about: ['/checkout'] })).toBe('placed');
    expect(events.sent).toEqual([{ event: 'place-docs', data: { docs: [{ slug: 'plan', about: ['/checkout'] }] } }]);
    expect(cards.takeWaiting()).toEqual({});
  });

  it('keeps them for the next board to connect, and hands them over only once', () => {
    const events = stream(0);
    const cards = new DocPlacements(events);
    expect(cards.place({ slug: 'plan', about: [] })).toBe('waiting');
    cards.place({ slug: 'brief', about: [] });
    cards.place({ slug: 'plan', about: ['/cart'] });
    expect(events.sent).toEqual([]);
    expect(cards.takeWaiting()).toEqual({
      'place-docs': {
        docs: [
          { slug: 'brief', about: [] },
          { slug: 'plan', about: ['/cart'] },
        ],
      },
    });
    expect(cards.takeWaiting()).toEqual({});
  });
});
