import { Client } from '@modelcontextprotocol/sdk/client/index.js';
import { InMemoryTransport } from '@modelcontextprotocol/sdk/inMemory.js';
import { describe, expect, it, vi } from 'vitest';
import type { Thread } from '../../src/shared/comment.ts';
import type { ProjectContext } from '../../src/shared/context.ts';
import { withoutHiddenThreads, withoutPrivate } from '../comments/forClaude.ts';
import { EditStore } from '../edits.ts';
import { createMcpServer, type McpOptions } from './server.ts';

const CONTEXT = { components: [], tokens: {}, tokenFiles: {}, breakpoints: {}, docs: [] } as unknown as ProjectContext;

async function connect(opts: McpOptions, store = new EditStore(null, () => {})) {
  const server = createMcpServer(store, async () => CONTEXT, opts);
  const [ours, theirs] = InMemoryTransport.createLinkedPair();
  await server.connect(ours);
  const client = new Client({ name: 'test', version: '1' });
  await client.connect(theirs);
  return client;
}

const read = async (client: Client, name: string) =>
  JSON.parse(((await client.callTool({ name, arguments: {} })).content as { text: string }[])[0].text);

describe('list_screens before and after a canvas tab has reported', () => {
  it('says no tab has reported, instead of an empty list that reads as an empty board', async () => {
    const client = await connect({});
    const reply = await read(client, 'list_screens');
    expect(reply.screens).toEqual([]);
    expect(reply.note).toMatch(/no canvas tab/i);
    expect(reply.note).toMatch(/open the canvas/i);
    await client.close();
  });

  it('is an empty list for a board a tab has reported with no screens on it', async () => {
    const client = await connect({ boardNotes: () => ({ notes: [], docs: [], lines: [] }) });
    expect(await read(client, 'list_screens')).toEqual([]);
    await client.close();
  });

  it('is the list of screens when there are some', async () => {
    const client = await connect({
      names: () => [{ name: 'Home · / · Laptop', kind: 'screen', page: '/', device: 'Laptop' }],
    });
    expect(await read(client, 'list_screens')).toEqual([{ name: 'Home · / · Laptop', page: '/', device: 'Laptop' }]);
    await client.close();
  });

  it('names the param route a screen is on', async () => {
    const screen = { name: 'Order · /orders/1 · Laptop', kind: 'screen' as const, page: '/orders/1', device: 'Laptop' };
    const client = await connect({ names: () => [{ ...screen, route: '/orders/:id' }] });
    expect(await read(client, 'list_screens')).toMatchObject([{ page: '/orders/1', route: '/orders/:id' }]);
    await client.close();
  });
});

describe('what was recorded before the project named what to leave out', () => {
  const said = { page: '/', selector: 'tr > td.who', text: 'zqold' };
  const event = { at: '2026-12-01T10:00:00Z', who: { kind: 'person' as const, name: 'A' }, event: 'sent' as const };

  it.each([[['td.who']], [['td:not(.open)', 'p:has(.x)', 'p:is(.a, .b)']], [['*']]])(
    'reaches Claude in blocks through every tool that says it, none of them failing: %j',
    async (leaveOut) => {
      const element = { source: null, classes: 'who', ...said, html: '<td class="who">zqold</td>' };
      const changes = [{ prop: 'gap', from: '1px', to: '2px' }];
      const store = new EditStore(null, () => {});
      await store.send([{ id: 'e_abcd_01', framework: 'react', css: 'none', element, changes, status: 'pending' }]);
      const activity = { recent: () => [{ ...event, ...said, changes: 'gap' }] } as unknown as McpOptions['activity'];
      const client = await connect({ activity, leaveOut: () => leaveOut }, store);
      const answers = [
        JSON.stringify(await client.callTool({ name: 'get_pending_edits', arguments: {} })),
        JSON.stringify(await client.readResource({ uri: 'canvas://activity' })),
        JSON.stringify(await client.readResource({ uri: 'canvas://edits/e_abcd_01/context' })),
      ];
      for (const answer of answers) {
        expect(answer).toContain('█');
        expect(answer).not.toMatch(/zqold/);
      }
      expect(answers[0]).toContain('td.who');
      await client.close();
    },
  );
});

it('finds what a comment is on by what was recorded, though Claude is given blocks of it', async () => {
  const anchor = {
    kind: 'element' as const,
    ...{ page: '/', selector: '#zqid', text: 'zqold', html: '<p id="zqid">zqold</p>', offset: { x: 0, y: 0 } },
  };
  const message = { id: 'm', author: { kind: 'person' as const, name: 'A' }, body: 'Bigger?', createdAt: '2026' };
  const thread: Thread = { id: 't', anchor, resolved: false, createdAt: '2026', messages: [message] };
  const store = {
    list: () => [thread],
    get: () => thread,
    wroteHere: () => false,
    reply: async () => thread,
    setResolved: async () => thread,
  };
  const suggest = vi.fn(async () => ({}) as never);
  const comments = withoutPrivate(
    withoutHiddenThreads(store, () => new Set()),
    () => ['.who'],
  );
  const client = await connect({ comments, suggest });
  const changes = [{ prop: 'padding-top', value: '8px' }];
  const answer = await client.callTool({ name: 'suggest_edits', arguments: { id: 't', changes, note: 'So?' } });
  expect(suggest).toHaveBeenCalledWith(
    expect.objectContaining({ selector: '#zqid', text: 'zqold', html: anchor.html }),
  );
  expect(JSON.stringify(answer)).not.toMatch(/zq/);
  await client.close();
});

describe('tool descriptions that say which of two tools to use', () => {
  it('sends a comment thread that wants a preview from propose_variant to suggest_edits', async () => {
    const client = await connect({});
    const { tools } = await client.listTools();
    expect(tools.find((t) => t.name === 'propose_variant')?.description).toContain('suggest_edits');
    await client.close();
  });
});
