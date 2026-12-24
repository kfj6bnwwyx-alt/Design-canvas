import { randomUUID } from 'node:crypto';
import type http from 'node:http';
import { StreamableHTTPServerTransport } from '@modelcontextprotocol/sdk/server/streamableHttp.js';
import type { AgentStatus } from '../src/shared/agentStatus.ts';
import type { ProjectContext } from '../src/shared/context.ts';
import { RUN_HEADER } from './claude/command.ts';
import { RUN_QUERY } from './claude/runQuery.ts';
import type { ClaudeRuns } from './claude/runs.ts';
import type { EditStore } from './edits.ts';
import { isRunTaker, type Taker } from './editTakes.ts';
import { json, localHost } from './http.ts';
import { OUTSIDE } from './mcp/editTools.ts';
import { createMcpServer, type McpOptions } from './mcp/server.ts';

export { editContext } from './mcp/resources.ts';
export { createMcpServer, type McpOptions };

export const MCP_PATH = '/__canvas/mcp';
const SESSION_HEADER = 'mcp-session-id';

/**
 * Who is asking. The transport keeps no sessions, so each client is given an id to send back: a client sends the
 * `mcp-session-id` of any response with every request after it. `run` is the run it comes from, if it's one that's going;
 * a client that names a run as its session is given an id of its own instead.
 */
function takerOf(req: http.IncomingMessage, res: http.ServerResponse, run: Taker | undefined): Taker {
  if (run) return run;
  const id = req.headers[SESSION_HEADER];
  if (typeof id === 'string' && !isRunTaker(id)) return { id, name: OUTSIDE.name };
  res.setHeader(SESSION_HEADER, randomUUID());
  return OUTSIDE;
}

/** The address another agent's run is given, since it can't send a header (runQuery.ts). */
const saysRun = (req: http.IncomingMessage) => !!req.url?.endsWith(`?${RUN_QUERY}`);

/** `POST /__canvas/mcp`: MCP over streamable HTTP, for `claude mcp add --transport http canvas <url>`. */
export function mcpHandler(
  store: EditStore,
  context: () => Promise<ProjectContext>,
  opts: McpOptions = {},
  runs?: Pick<ClaudeRuns, 'byToken' | 'taker'>,
) {
  return async (req: http.IncomingMessage, res: http.ServerResponse) => {
    // Local clients only, and never a browser: MCP clients send no Origin, while any page (another
    // site, or the proxied app's own scripts on this origin) does. No DNS-rebound hostnames either.
    if (!localHost(req) || req.headers.origin !== undefined) return json(res, { error: 'forbidden' }, 403);
    // Only a run the canvas started, while it's going, gets the tool that asks the person, and only for itself; other
    // clients have their own way to ask. What says it's a run and isn't one going is still held to what a run may load.
    const token = req.headers[RUN_HEADER];
    const access = typeof token === 'string' ? runs?.byToken(token) : undefined;
    const taker = takerOf(req, res, access?.taker ?? (saysRun(req) ? runs?.taker() : undefined));
    const approvals = access?.approvals;
    // What a session or run does on the board says it's still at work, so what it took stays its own.
    const setStatus = (status: AgentStatus | null) => {
      store.takes.heard(taker);
      opts.setStatus?.(status);
    };
    const server = createMcpServer(store, context, {
      ...opts,
      taker,
      setStatus,
      run: token !== undefined,
      ...(approvals && { approvals }),
    });
    // A run's calls can wait a long time on the person, so they answer over a stream that can show signs of life.
    const transport = new StreamableHTTPServerTransport({
      sessionIdGenerator: undefined,
      enableJsonResponse: !approvals,
    });
    res.on('close', () => {
      transport.close().catch(() => {});
      server.close().catch(() => {});
    });
    await server.connect(transport);
    await transport.handleRequest(req, res);
  };
}
