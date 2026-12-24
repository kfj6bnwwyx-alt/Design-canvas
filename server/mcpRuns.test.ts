// Who the MCP handler takes a caller for: a run the canvas started, or a connected session.
import http from 'node:http';
import type { AddressInfo } from 'node:net';
import { Client } from '@modelcontextprotocol/sdk/client/index.js';
import { StreamableHTTPClientTransport } from '@modelcontextprotocol/sdk/client/streamableHttp.js';
import { afterEach, describe, expect, it, vi } from 'vitest';
import type { Edit } from '../src/shared/edit.ts';
import { Approvals } from './claude/approvals.ts';
import { RUN_HEADER } from './claude/command.ts';
import { EditStore } from './edits.ts';
import { runTaker } from './editTakes.ts';
import { mcpHandler } from './mcp.ts';

// A real server: how long it takes is the machine's.
vi.setConfig({ testTimeout: 30_000 });

const edit: Edit = {
  id: 'e_1',
  framework: 'react',
  css: 'tailwind',
  element: { source: null, page: '/', selector: '.a', classes: '', text: '', html: '<div></div>' },
  changes: [{ prop: 'padding-top', from: 'py-3', to: 'pt-4' }],
  status: 'pending',
};

const TOKEN = 'token-of-r1';
/** The two ways a run says it's one: Claude's by a header, another agent's by its address. */
const WAYS: [Record<string, string>, string][] = [
  [{ [RUN_HEADER]: TOKEN }, ''],
  [{}, '?from=run'],
];
const open: (() => void)[] = [];
afterEach(() => {
  for (const close of open.splice(0)) close();
});

async function canvas(going: string | null = 'r1') {
  const store = new EditStore(null, () => {});
  store.send([edit]);
  const taker = () => (going ? runTaker(going) : undefined);
  const approvals = new Approvals('/project', () => {});
  const handle = mcpHandler(store, async () => ({}) as never, {}, { token: TOKEN, approvals, taker });
  const server = http.createServer((req, res) => void handle(req, res));
  await new Promise<void>((resolve) => server.listen(0, '127.0.0.1', resolve));
  open.push(() => server.close());
  const { port } = server.address() as AddressInfo;
  const connect = async (headers: Record<string, string> = {}, query = '') => {
    const client = new Client({ name: 'test', version: '1.0.0' });
    const url = new URL(`http://127.0.0.1:${port}/${query}`);
    await client.connect(new StreamableHTTPClientTransport(url, { requestInit: { headers } }));
    open.push(() => void client.close());
    return client;
  };
  return { store, connect };
}

const takeAll = (client: Client) => client.callTool({ name: 'get_pending_edits', arguments: {} });
const holder = (store: EditStore) => store.takes.holders(['e_1'])[0]?.by.id;

describe('who takes an edit', () => {
  it('is the run going, known by its header or by its address', async () => {
    for (const how of WAYS) {
      const { store, connect } = await canvas();
      await takeAll(await connect(...how));
      expect(holder(store)).toBe(runTaker('r1').id);
    }
  });

  it('is a session once no run is going, whatever the caller says it is', async () => {
    for (const how of WAYS) {
      const { store, connect } = await canvas(null);
      await takeAll(await connect(...how));
      expect(holder(store)).toEqual(expect.any(String));
      expect(holder(store)).not.toContain('run');
    }
  });

  it('is never a run for a session that names one as its own', async () => {
    const { store, connect } = await canvas();
    await takeAll(await connect({ 'mcp-session-id': runTaker('r1').id }));
    expect(holder(store)).toBe('outside');
  });
});
