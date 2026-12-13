import fs from 'node:fs/promises';
import os from 'node:os';
import path from 'node:path';
import { afterEach, beforeEach, describe, expect, it } from 'vitest';
import { DOC_QUEUE_FILE, fileQueue } from './docCardQueue.ts';
import { DocPlacements } from './docPlacements.ts';

const stream = (listeners: number) => {
  const sent: { event: string; data: unknown }[] = [];
  return { sent, listeners, send: (event: string, data: unknown) => sent.push({ event, data }) };
};

const docsOf = (cards: DocPlacements) =>
  (cards.pending()['place-docs'] as { docs: { id: string; slug: string; about: string[] }[] } | undefined)?.docs ?? [];
const idsOf = (cards: DocPlacements) => docsOf(cards).map((d) => d.id);

describe('cards for the documents Claude makes', () => {
  it('asks an open board at once, with an id to claim it by', () => {
    const events = stream(1);
    const cards = new DocPlacements(events);
    expect(cards.place({ slug: 'plan', about: ['/checkout'] })).toBe('placed');
    expect(events.sent).toEqual([
      { event: 'place-docs', data: { docs: [{ slug: 'plan', about: ['/checkout'], id: expect.any(String) }] } },
    ]);
  });

  it('keeps what no board has claimed, the newest of a slug only, for each board that connects', () => {
    const cards = new DocPlacements(stream(0));
    expect(cards.place({ slug: 'plan', about: [] })).toBe('waiting');
    cards.place({ slug: 'brief', about: [] });
    cards.place({ slug: 'plan', about: ['/cart'] });
    expect(docsOf(cards).map((d) => [d.slug, d.about])).toEqual([
      ['brief', []],
      ['plan', ['/cart']],
    ]);
  });

  it('gives each request to the first board that claims it, and to no other', () => {
    const cards = new DocPlacements(stream(2));
    cards.place({ slug: 'plan', about: [] });
    cards.place({ slug: 'brief', about: [] });
    const [plan, brief] = idsOf(cards);
    expect(cards.claim([plan, brief, plan])).toEqual([plan, brief]);
    expect(cards.claim([plan, brief])).toEqual([]);
    expect(cards.pending()).toEqual({});
    expect(cards.claim(['made-up'])).toEqual([]);
  });
});

describe('the queue kept in the project', () => {
  let root: string;
  const file = () => path.join(root, '.canvas', DOC_QUEUE_FILE);
  const restarted = async () => {
    const queue = fileQueue(root);
    const cards = new DocPlacements(stream(0), queue);
    await cards.load();
    return { cards, queue };
  };
  beforeEach(async () => {
    root = await fs.realpath(await fs.mkdtemp(path.join(os.tmpdir(), 'canvas-queue-')));
  });
  afterEach(() => fs.rm(root, { recursive: true, force: true, maxRetries: 5, retryDelay: 50 }));

  it('is still there after a restart, until it is claimed', async () => {
    const first = await restarted();
    first.cards.place({ slug: 'plan', about: ['/cart'] });
    await first.queue.flush();

    const second = await restarted();
    expect(docsOf(second.cards)).toEqual([{ slug: 'plan', about: ['/cart'], id: idsOf(first.cards)[0] }]);
    second.cards.claim(idsOf(second.cards));
    await second.queue.flush();

    expect(docsOf((await restarted()).cards)).toEqual([]);
  });

  it('keeps its file out of git', async () => {
    const first = await restarted();
    first.cards.place({ slug: 'plan', about: [] });
    await first.queue.flush();
    expect(await fs.readFile(path.join(root, '.canvas', '.gitignore'), 'utf8')).toMatch(/^doc-cards\.json$/m);
  });

  it('starts empty when the file is no use', async () => {
    await fs.mkdir(path.dirname(file()), { recursive: true });
    await fs.writeFile(file(), '<<<<<<< HEAD');
    expect(docsOf((await restarted()).cards)).toEqual([]);
  });
});
