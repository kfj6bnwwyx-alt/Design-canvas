import type { McpServer } from '@modelcontextprotocol/sdk/server/mcp.js';
import { z } from 'zod';
import type { RunApprovals } from '../claude/approvals.ts';
import { APPROVAL_TOOL } from '../claude/command.ts';

/** Often enough that nothing between Claude Code and here takes a quiet connection for a dead one. */
const KEEP_ALIVE = 30_000;

/** The permission tool for runs the canvas started: Claude Code calls it, and it waits for the person's answer. */
export function registerApprovalTool(server: McpServer, approvals: RunApprovals) {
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
    async ({ tool_name, input }, { signal, sendNotification }) => {
      const beat = setInterval(() => {
        sendNotification({
          method: 'notifications/message',
          params: { level: 'debug', data: 'Waiting for the person on the canvas.' },
        }).catch(() => {});
      }, KEEP_ALIVE);
      try {
        const decision = await approvals.request(tool_name, input, signal, true);
        return { content: [{ type: 'text' as const, text: JSON.stringify(decision) }] };
      } finally {
        clearInterval(beat);
      }
    },
  );
}
