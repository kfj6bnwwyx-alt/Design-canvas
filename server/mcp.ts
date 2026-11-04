import type http from 'node:http';
import { StreamableHTTPServerTransport } from '@modelcontextprotocol/sdk/server/streamableHttp.js';
import type { ProjectContext } from '../src/shared/context.ts';
import type { Approvals } from './claude/approvals.ts';
import { RUN_HEADER } from './claude/command.ts';
import type { EditStore } from './edits.ts';
import { json, localHost } from './http.ts';
import { createMcpServer, type McpOptions } from './mcp/server.ts';

export { editContext } from './mcp/resources.ts';
export { createMcpServer, type McpOptions };

export const MCP_PATH = '/__canvas/mcp';

/** `POST /__canvas/mcp`: MCP over streamable HTTP, for `claude mcp add --transport http canvas <url>`. */
export function mcpHandler(
  store: EditStore,
  context: () => Promise<ProjectContext>,
  opts: McpOptions = {},
  runs?: { token: string; approvals: Approvals },
) {
  return async (req: http.IncomingMessage, res: http.ServerResponse) => {
    // Local clients only, and never a browser: MCP clients send no Origin, while any page (another
    // site, or the proxied app's own scripts on this origin) does. No DNS-rebound hostnames either.
    if (!localHost(req) || req.headers.origin !== undefined) return json(res, { error: 'forbidden' }, 403);
    // Only runs the canvas started get the tool that asks the person; other clients have their own way to ask.
    const ours = runs && req.headers[RUN_HEADER] === runs.token;
    const server = createMcpServer(store, context, ours ? { ...opts, approvals: runs.approvals } : opts);
    // A run's calls can wait a long time on the person, so they answer over a stream that can show signs of life.
    const transport = new StreamableHTTPServerTransport({ sessionIdGenerator: undefined, enableJsonResponse: !ours });
    res.on('close', () => {
      transport.close().catch(() => {});
      server.close().catch(() => {});
    });
    await server.connect(transport);
    await transport.handleRequest(req, res);
  };
}
