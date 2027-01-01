// Who the MCP handler takes a caller for: a run the canvas started, or a connected session.
import http from 'node:http';
import type { AddressInfo } from 'node:net';
import { Client } from '@modelcontextprotocol/sdk/client/index.js';
import { StreamableHTTPClientTransport } from '@modelcontextprotocol/sdk/client/streamableHttp.js';
import { afterEach, describe, expect, it, vi } from 'vitest';
import type { Edit } from '../src/shared/edit.ts';
import { Approvals } from './claude/approvals.ts';
import { APPROVAL_TOOL, RUN_HEADER } from './claude/command.ts';
import { NO_RULES } from './claude/denyRules.ts';
import { LOOK_TOOLS, type Look, servedToLook } from './claude/lookOnly.ts';
import { EditStore } from './edits.ts';
import { runTaker } from './editTakes.ts';
import { INSTRUCTIONS_LIMIT } from './mcp/instructions.ts';
import { type McpOptions, mcpHandler } from './mcp.ts';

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

async function canvas(
  going: string | null = 'r1',
  stopped = false,
  addScreen?: McpOptions['addScreen'],
  opts: McpOptions = {},
  component?: { id: string; name: string },
  look?: Look,
) {
  const store = new EditStore(null, () => {});
  store.send([edit]);
  const approvals = new Approvals('/project', () => {});
  const taker = runTaker(going ?? '');
  const runs = {
    taker: () => (going ? taker : undefined),
    isGoing: () => !!going,
    lookOf: (by: { id: string }) => (going && by.id === taker.id ? look : undefined),
    componentOf: (by: { id: string }) => (by.id === taker.id ? component : undefined),
    byToken: (token: string) => {
      if (!going || token !== TOKEN) return undefined;
      const claim = (file: string) => approvals.claim(taker.id, file);
      const its = { taker, claim, ...(look && { look }) };
      return stopped ? its : { ...its, approvals: approvals.of(going, NO_RULES) };
    },
  };
  const setStatus = vi.fn();
  const handle = mcpHandler(
    store,
    async () => ({}) as never,
    { ...opts, setStatus, ...(addScreen && { addScreen }) },
    runs,
  );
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
  const end = () => {
    going = null;
  };
  return { store, approvals, setStatus, connect, end };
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

const toolNames = async (client: Client) => (await client.listTools()).tools.map((t) => t.name);

describe('the permission tool', () => {
  it('is only for a run that is going, by its own token', async () => {
    const { connect } = await canvas();
    expect(await toolNames(await connect({ [RUN_HEADER]: TOKEN }))).toContain(APPROVAL_TOOL);
    expect(await toolNames(await connect({ [RUN_HEADER]: 'another' }))).not.toContain(APPROVAL_TOOL);
    expect(await toolNames(await connect())).not.toContain(APPROVAL_TOOL);
    expect(await toolNames(await connect({}, '?from=run'))).not.toContain(APPROVAL_TOOL);
  });

  it('is gone once the run was stopped, or has ended, and calling it asks nobody', async () => {
    for (const [going, stopped] of [
      ['r1', true],
      [null, false],
    ] as const) {
      const { approvals, connect } = await canvas(going, stopped);
      const late = await connect({ [RUN_HEADER]: TOKEN });
      expect(await toolNames(late)).not.toContain(APPROVAL_TOOL);
      const input = { tool_name: 'Bash', input: { command: 'ls' } };
      const said = await late.callTool({ name: APPROVAL_TOOL, arguments: input });
      expect(said.isError).toBe(true);
      expect(approvals.list()).toEqual([]);
    }
  });

  it('puts what a run asks down to that run', async () => {
    const { approvals, connect } = await canvas();
    const run = await connect({ [RUN_HEADER]: TOKEN });
    const input = { tool_name: 'Bash', input: { command: 'ls' } };
    const asked = run.callTool({ name: APPROVAL_TOOL, arguments: input });
    await vi.waitFor(() => expect(approvals.list()).toMatchObject([{ turn: 'r1', detail: 'ls' }]));
    approvals.answer(approvals.list()[0].id, true);
    expect(JSON.stringify((await asked).content)).toContain('allow');
  });
});

describe('what a run may load', () => {
  it('stays without a query for whatever says it is a run, going or not, and not for a session', async () => {
    const { connect } = await canvas(null);
    const add = { name: 'add_screen', arguments: { page: '/a?token=x' } };
    const refused = await (await connect({ [RUN_HEADER]: TOKEN })).callTool(add);
    const session = await (await connect()).callTool(add);
    expect(JSON.stringify(refused.content)).toMatch(/validation/i);
    expect(JSON.stringify(session.content)).toContain('Adding screens is not available');
  });
});

describe('a status', () => {
  it('is kept by who said it: the run going, or that session', async () => {
    const { setStatus, connect } = await canvas();
    const say = { name: 'set_status', arguments: { text: 'Reading' } };
    await (await connect({ [RUN_HEADER]: TOKEN })).callTool(say);
    await (await connect({}, '?from=run')).callTool(say);
    await (await connect({ 'mcp-session-id': 's1' })).callTool(say);
    expect(setStatus.mock.calls.map(([asker]) => asker)).toEqual([runTaker('r1').id, runTaker('r1').id, 's1']);
  });

  it('is not taken from a run that ended while its call was under way', async () => {
    for (const how of WAYS) {
      let settle = (_: null) => {};
      const added = new Promise<null>((resolve) => {
        settle = resolve;
      });
      const addScreen = vi.fn(() => added);
      const { setStatus, connect, end } = await canvas('r1', false, addScreen);
      const run = await connect(...how);
      const adding = run.callTool({ name: 'add_screen', arguments: { page: '/' } });
      await vi.waitFor(() => expect(addScreen).toHaveBeenCalled());
      end();
      settle(null);
      expect((await adding).isError).toBeFalsy();
      expect(setStatus).not.toHaveBeenCalled();
    }
  });
});

describe('a page of a deployed site the canvas doesn’t know', () => {
  const setup = async () => {
    const asked: string[] = [];
    const ask =
      <T>(answer: T) =>
      async (page: string) => {
        asked.push(page);
        return answer;
      };
    const drafts = {
      drafts: {} as never,
      snapshots: { on: false } as never,
      boardPages: () => [],
      noApp: false,
      readPage: ask({ error: 'read' }),
      promote: (_: string, page: string) => ask('swapped' as never)(page),
    };
    const { setStatus: _said, ...opts } = {
      setStatus: undefined,
      screenshot: ask({ png: Buffer.from('') }),
      pageExists: ask(true),
      drafts,
      whyNotKnown: async (page: string) => (page === '/known' ? null : 'UNKNOWN'),
    };
    return { asked, ...(await canvas('r1', false, async () => null, opts)) };
  };
  const calls = (page: string): [string, Record<string, unknown>][] => [
    ['screenshot_page', { page }],
    ['add_screen', { page }],
    ['add_screens', { pages: [{ page }], devices: ['Laptop'] }],
    ['add_screen', { page, allow_missing: true }],
    ['draft_screen', { name: 'A', from_page: page, selector: '.a', element_html: '<b></b>' }],
    ['promote_draft', { draft: '/__canvas-draft/a', page }],
  ];

  it('is refused to a run by every tool that would have the site asked for it, before it is', async () => {
    const { connect, asked } = await setup();
    const run = await connect({ [RUN_HEADER]: TOKEN });
    for (const [name, args] of calls('/secret')) {
      const answer = await run.callTool({ name, arguments: args });
      expect(JSON.stringify(answer.content), name).toContain('UNKNOWN');
    }
    expect(asked).toEqual([]);
  });

  it('is refused to a run with a ? or a #, on any app, by every tool that would load it', async () => {
    const { connect, asked } = await setup();
    const run = await connect({ [RUN_HEADER]: TOKEN });
    for (const page of ['/known?said=x', '/known#said'])
      for (const [name, args] of calls(page)) {
        const answer = await run.callTool({ name, arguments: args });
        expect(JSON.stringify(answer.content), name).toContain('A page with no ? or #');
      }
    expect(asked).toEqual([]);
  });

  it('is loaded for a run that is known to have it, and for a connected session either way', async () => {
    const { connect, asked } = await setup();
    const run = await connect({ [RUN_HEADER]: TOKEN });
    await run.callTool({ name: 'screenshot_page', arguments: { page: '/known' } });
    const session = await connect();
    await session.callTool({ name: 'screenshot_page', arguments: { page: '/secret' } });
    expect(asked).toEqual(['/known', '/secret']);
  });
});

describe('a draft another run is drawing', () => {
  const setup = async () => {
    const wrote: string[] = [];
    const drafts = {
      drafts: {
        write: async (slug: string) => {
          wrote.push(slug);
          return `.canvas/drafts/${slug}.html`;
        },
        keepUnshown: async () => null,
      } as never,
      snapshots: { on: false, lastSeen: async () => null } as never,
      boardPages: () => [],
      noApp: false,
      readPage: async () => ({ error: 'no' }) as never,
      promote: async (slug: string) => {
        wrote.push(`promoted ${slug}`);
        return { kept: '.canvas/drafts/.removed/checkout.html' };
      },
    };
    const made = await canvas('r1', false, async () => null, { drafts });
    made.approvals.claim('other', '.canvas/drafts/checkout.html');
    return { wrote, ...made };
  };
  const drawn = { name: 'Checkout', html: '<p>Hi</p>' };
  const promoted = { draft: '/__canvas-draft/checkout', page: '/checkout' };

  it('is neither drawn over nor swapped by this one, which is told how to go on', async () => {
    const { connect, wrote } = await setup();
    const run = await connect({ [RUN_HEADER]: TOKEN });
    const again = await run.callTool({ name: 'draft_screen', arguments: drawn });
    expect(again.isError).toBe(true);
    expect(JSON.stringify(again.content)).toContain('another name');
    const replacing = await run.callTool({
      name: 'draft_screen',
      arguments: { ...drawn, name: 'Mine', replaces: promoted.draft },
    });
    const swapped = await run.callTool({ name: 'promote_draft', arguments: promoted });
    for (const answer of [replacing, swapped]) {
      expect(answer.isError).toBe(true);
      expect(JSON.stringify(answer.content)).toContain('changing this file right now');
    }
    expect(wrote).toEqual([]);
    expect((await run.callTool({ name: 'draft_screen', arguments: { ...drawn, name: 'Mine' } })).isError).toBeFalsy();
    expect(wrote).toEqual(['mine']);
  });

  it('is not held from a connected session, which has its own person', async () => {
    const { connect, wrote } = await setup();
    const session = await connect();
    await session.callTool({ name: 'draft_screen', arguments: drawn });
    await session.callTool({ name: 'promote_draft', arguments: promoted });
    expect(wrote).toEqual(['checkout', 'promoted checkout']);
  });
});

describe('an option drawn by a run that was asked for options of a component', () => {
  const BUTTON = { id: 'src/ui/Button.tsx#Button', name: 'Button' };
  const drafts = {
    drafts: { write: async () => 'x', keepUnshown: async () => null } as never,
    snapshots: { on: false, lastSeen: async () => null } as never,
    boardPages: () => [],
    noApp: false,
    readPage: async () => ({ error: 'no' }) as never,
    promote: async () => ({ kept: '' }),
  };
  const option = { name: 'Roomy', html: '<p>Hi</p>', option_of: '/.canvas-sheet/Button.html', adds: ['icon'] };

  it('goes on the board as that component’s, by what the canvas asked and not what the caller says', async () => {
    const addScreen = vi.fn(async () => null);
    const { connect } = await canvas('r1', false, addScreen, { drafts }, BUTTON);
    for (const [headers, query] of WAYS) {
      const run = await connect(headers, query);
      await run.callTool({ name: 'draft_screen', arguments: { ...option, component: 'src/Other.tsx#Other' } });
      expect(addScreen).toHaveBeenLastCalledWith(
        expect.objectContaining({ optionOf: option.option_of, adds: ['icon'], component: BUTTON }),
      );
    }
    await (await connect()).callTool({ name: 'draft_screen', arguments: option });
    expect(addScreen).toHaveBeenLastCalledWith(expect.not.objectContaining({ component: BUTTON }));
  });
});

describe('a run that was asked only to look', () => {
  const LOOK = { thread: 't_1' };
  const thread = (id: string) => ({
    id,
    anchor: { kind: 'element' as const, page: '/', selector: '.a', text: '', html: '<div></div>', role: '' },
    messages: [],
    resolved: false,
    createdAt: '2026-01-01T00:00:00Z',
  });
  const looks = async (stopped = false) => {
    const reply = vi.fn(async (id: string) => thread(id));
    const suggest = vi.fn(async () => null);
    const comments = {
      list: () => [thread('t_1'), thread('t_2')],
      get: thread,
      reply,
      setResolved: vi.fn(),
      wroteHere: () => false,
    } as unknown as McpOptions['comments'];
    const docs = { docs: {}, hidden: () => new Set() } as unknown as McpOptions['docs'];
    const drafts = {} as McpOptions['drafts'];
    const components = (async () => ({ components: [] })) as unknown as McpOptions['components'];
    const its = await canvas(
      'r1',
      stopped,
      undefined,
      { comments, docs, drafts, components, suggest },
      undefined,
      LOOK,
    );
    return { ...its, reply, suggest };
  };

  it('is served what reads, and what answers, however it says it is a run, stopped or not', async () => {
    const wanted = Object.keys(LOOK_TOOLS).filter(servedToLook).sort();
    for (const stopped of [false, true]) {
      const { connect } = await looks(stopped);
      for (const how of WAYS) {
        const names = (await toolNames(await connect(...how))).filter((name) => name !== APPROVAL_TOOL);
        expect(names.sort()).toEqual(wanted);
      }
    }
  });

  it('can call nothing else, by any name', async () => {
    const { connect, store } = await looks();
    for (const how of WAYS) {
      const client = await connect(...how);
      for (const name of Object.keys(LOOK_TOOLS).filter((tool) => !servedToLook(tool))) {
        const answer = await client.callTool({ name, arguments: { id: 'e_1', page: '/', reason: 'x' } });
        expect(answer.isError).toBe(true);
        expect(JSON.stringify(answer.content)).toMatch(/not found/i);
      }
    }
    expect(store.list()[0].status).toBe('pending');
    expect(holder(store)).toBeUndefined();
  });

  it('answers in its own thread and in no other', async () => {
    const { connect, reply, suggest } = await looks();
    for (const how of WAYS) {
      const client = await connect(...how);
      const say = (id: string) => client.callTool({ name: 'reply_to_comment', arguments: { id, body: 'x' } });
      const show = (id: string) =>
        client.callTool({
          name: 'suggest_edits',
          arguments: { id, note: 'x', changes: [{ prop: 'font-size', value: '16px' }] },
        });
      expect((await say('t_1')).isError).toBeFalsy();
      expect((await show('t_1')).isError).toBeFalsy();
      reply.mockClear();
      suggest.mockClear();
      expect((await say('t_2')).isError).toBe(true);
      expect((await show('t_2')).isError).toBe(true);
      expect(reply).not.toHaveBeenCalled();
      expect(suggest).not.toHaveBeenCalled();
    }
  });

  it('is told so', async () => {
    const { connect } = await looks();
    const client = await connect({ [RUN_HEADER]: TOKEN });
    expect(client.getInstructions()).toContain('asked only to look');
    expect(client.getInstructions()?.length).toBeLessThan(INSTRUCTIONS_LIMIT);
  });
});
