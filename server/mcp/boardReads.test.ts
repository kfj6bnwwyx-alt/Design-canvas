import { Client } from '@modelcontextprotocol/sdk/client/index.js';
import { InMemoryTransport } from '@modelcontextprotocol/sdk/inMemory.js';
import { describe, expect, it } from 'vitest';
import type { ProjectContext } from '../../src/shared/context.ts';
import { EditStore } from '../edits.ts';
import { createMcpServer, type McpOptions } from './server.ts';

async function connect(opts: McpOptions) {
  const server = createMcpServer(new EditStore(null, () => {}), async () => ({}) as ProjectContext, opts);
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

describe('tool descriptions that say which of two tools to use', () => {
  it('sends a comment thread that wants a preview from propose_variant to suggest_edits', async () => {
    const client = await connect({});
    const { tools } = await client.listTools();
    expect(tools.find((t) => t.name === 'propose_variant')?.description).toContain('suggest_edits');
    await client.close();
  });
});
