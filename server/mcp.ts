import type http from 'node:http';
import { McpServer } from '@modelcontextprotocol/sdk/server/mcp.js';
import { StreamableHTTPServerTransport } from '@modelcontextprotocol/sdk/server/streamableHttp.js';
import { z } from 'zod';
import type { Edit } from '../src/shared/edit.ts';
import type { EditStore } from './edits.ts';
import { json, localHost, sameOrigin } from './http.ts';

export const MCP_PATH = '/__canvas/mcp';

const INSTRUCTIONS = `The canvas is a visual editor running in front of this project's dev server. The user tweaks
spacing and type on live elements there, then presses "Send to Claude". Your job is to apply those edits to source.

1. Call get_pending_edits.
2. For each edit, find the element in source: use element.source (file:line) when set, else search for its
   classes, text and the html snippet; element.page is the route it was on.
3. Apply each change. With a CSS framework (edit.css is "tailwind" or "bootstrap"), "from" is the class that sets
   the property today and "to" is the class to use instead: "py-3 → pt-4" means keep py-3's bottom and override the
   top (rewrite as "pt-4 pb-3" or add pt-4, whichever fits the code). Classes with a prefix such as md:max-xl: apply
   only to that screen range. Without a framework, "from" and "to" are CSS values. offScale: true means the user
   typed a value off the design scale on purpose; keep it unless the project's conventions forbid arbitrary values.
4. If the element is rendered from a shared component, change the component unless that would clearly affect
   other places the user didn't mean to change; say which you chose in the note.
5. Call mark_applied(id, note) with the file:line you changed, or mark_failed(id, reason) if you couldn't.
   The canvas then re-measures the element in the running app and marks the edit verified, or failed with the
   difference, so report honestly.`;

/** What `get_pending_edits` returns for one edit: the payload without its status bookkeeping. */
function forClaude(e: Edit) {
  const { status: _s, reason: _r, note: _n, ...rest } = e;
  return rest;
}

/** A fresh MCP server over the shared edit store (the transport is stateless: one per request). */
export function createMcpServer(store: EditStore): McpServer {
  const server = new McpServer({ name: 'canvas', version: '0.1.0' }, { instructions: INSTRUCTIONS });
  const text = (data: unknown) => ({ content: [{ type: 'text' as const, text: JSON.stringify(data, null, 2) }] });
  const error = (message: string) => ({ content: [{ type: 'text' as const, text: message }], isError: true });

  server.registerTool(
    'get_pending_edits',
    {
      title: 'Get pending canvas edits',
      description:
        'The visual edits the user sent from the canvas that are waiting to be applied to source, with the element ' +
        'each one targets and its changes (from → to). Empty when nothing is waiting.',
      annotations: { readOnlyHint: true },
    },
    async () => text({ edits: store.pending().map(forClaude) }),
  );

  server.registerTool(
    'mark_applied',
    {
      title: 'Mark a canvas edit applied',
      description:
        'Report that you changed the source for one edit. The canvas then re-measures the element in the running app ' +
        'and marks it verified, or failed with the difference.',
      inputSchema: {
        id: z.string().describe('The edit id, e.g. "e_03".'),
        note: z
          .string()
          .max(2000)
          .optional()
          .describe('What you changed, with file:line, e.g. "src/Card.tsx:12 py-3 → pt-4 pb-3".'),
      },
    },
    async ({ id, note }) => {
      const e = store.get(id);
      if (!e) return error(`No edit with id ${id}. Call get_pending_edits for the current list.`);
      if (e.status !== 'pending')
        return error(`Edit ${id} is ${e.status}, not pending; it may have been resent or withdrawn.`);
      const result = store.setStatus(id, 'applied', note);
      return typeof result === 'string' ? error(result) : text({ id, status: result.status });
    },
  );

  server.registerTool(
    'mark_failed',
    {
      title: 'Mark a canvas edit failed',
      description:
        "Report that you couldn't apply one edit (element not found, class built at runtime, ambiguous target). " +
        'The user sees the reason in the canvas.',
      inputSchema: {
        id: z.string().describe('The edit id, e.g. "e_03".'),
        reason: z.string().min(1).max(2000).describe('Why, in a sentence the user can act on.'),
      },
    },
    async ({ id, reason }) => {
      const e = store.get(id);
      if (!e) return error(`No edit with id ${id}. Call get_pending_edits for the current list.`);
      const result = store.setStatus(id, 'failed', reason);
      return typeof result === 'string' ? error(result) : text({ id, status: result.status });
    },
  );

  return server;
}

/** `POST /__canvas/mcp`: MCP over streamable HTTP, for `claude mcp add --transport http canvas <url>`. */
export function mcpHandler(store: EditStore) {
  return async (req: http.IncomingMessage, res: http.ServerResponse) => {
    // Local clients only: no other site's page, no DNS-rebound hostnames.
    if (!localHost(req) || !sameOrigin(req)) return json(res, { error: 'forbidden' }, 403);
    const server = createMcpServer(store);
    const transport = new StreamableHTTPServerTransport({ sessionIdGenerator: undefined, enableJsonResponse: true });
    res.on('close', () => {
      transport.close().catch(() => {});
      server.close().catch(() => {});
    });
    await server.connect(transport);
    await transport.handleRequest(req, res);
  };
}
