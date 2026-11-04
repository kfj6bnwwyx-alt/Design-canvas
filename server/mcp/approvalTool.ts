import type { McpServer } from '@modelcontextprotocol/sdk/server/mcp.js';
import { z } from 'zod';
import type { Approvals } from '../claude/approvals.ts';
import { APPROVAL_TOOL } from '../claude/command.ts';

/** The permission tool for runs the canvas started: Claude Code calls it, and it waits for the person's answer. */
export function registerApprovalTool(server: McpServer, approvals: Approvals) {
  server.registerTool(
    APPROVAL_TOOL,
    {
      title: 'Ask the person on the canvas',
      description: 'Asks the person at the canvas whether a tool may run.',
      inputSchema: {
        tool_name: z.string(),
        input: z.record(z.string(), z.unknown()),
        tool_use_id: z.string().optional(),
      },
    },
    async ({ tool_name, input }) => {
      const decision = await approvals.request(tool_name, input);
      return { content: [{ type: 'text' as const, text: JSON.stringify(decision) }] };
    },
  );
}
